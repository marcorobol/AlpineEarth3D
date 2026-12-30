import { normalizeSport, SPORT_CHOICES } from './sports';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import type * as maplibregl from 'maplibre-gl';
import { categoryCounts, filterByCategory, sportCategory, type SportCategory } from '../strava/activities';
import type { MyActivitiesPanel } from '../ui/myActivitiesPanel';
import { trackLayerIds } from './layers';
import { importFiles, type ImportProgress, type ImportResult, type ImportedActivity } from './importer';
import { TrackOverlay } from './overlay';
import { approxSize, mergeActivities, sortActivities, type ActivityStore } from './store';

export const MY_TRACKS_IDS = trackLayerIds('mytracks');

/** Importazione in un Web Worker; senza Worker (o se non parte) nel thread principale. */
export function runImport(files: File[], onProgress: ImportProgress): Promise<ImportResult> {
  if (typeof Worker === 'undefined') return importFiles(files, onProgress);
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./importWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      return resolve(importFiles(files, onProgress));
    }
    worker.onmessage = (e: MessageEvent<{ type: 'progress'; done: number; total: number } | { type: 'done'; result: ImportResult } | { type: 'error'; message: string }>) => {
      const m = e.data;
      if (m.type === 'progress') return onProgress(m.done, m.total);
      worker.terminate();
      if (m.type === 'done') resolve(m.result);
      else reject(new Error(m.message));
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'errore del worker'));
    };
    worker.postMessage({ files });
  });
}

export interface MyActivitiesOptions {
  map: maplibregl.Map;
  panel: MyActivitiesPanel;
  store: ActivityStore;
  show: { tracks: boolean; heat: boolean };
  beforeLayer(): string | undefined;
  confirm(o: { title: string; body: string[]; confirm: string }): Promise<boolean>;
  onShare?(): void;
  /** Le attività sono cambiate (per le etichette in basso). */
  onChange?(): void;
}

const num = (n: number) => n.toLocaleString('it-IT');

/** "Le mie attività": tracce importate da file, salvate in IndexedDB, disegnate come quelle di Strava. */
export class MyActivitiesController {
  private list: ImportedActivity[] = [];
  private busy?: string;
  private message?: string;
  private readonly overlay: TrackOverlay;
  private sized?: { list: ImportedActivity[]; chars: number };
  private card: OpenCard | null = null;
  /** Categorie scelte nella legenda (vuoto = tutte); dura quanto la visita. */
  private only = new Set<SportCategory>();

  constructor(private readonly o: MyActivitiesOptions) {
    this.overlay = new TrackOverlay({ map: o.map, ids: MY_TRACKS_IDS, show: o.show, beforeLayer: o.beforeLayer, onShare: o.onShare, sports: { choices: SPORT_CHOICES, set: (id, sport) => void this.setSport(id, sport) }, onList: (current) => this.openPanel(current) });
    closeOnOtherCard(this, () => this.card?.close());
  }

  async init(): Promise<void> {
    try {
      // Lo sport si normalizza di nuovo alla lettura: le attività salvate prima degli alias nuovi (es. «Sci fuori pista»)
      // avevano il nome originale e finivano in «Altro».
      this.list = sortActivities((await this.o.store.all()).map((a) => ({ ...a, sport: normalizeSport(a.sport) })));
    } catch (e) {
      this.message = `Archivio del browser non disponibile: ${e instanceof Error ? e.message : e}. Le attività importate resteranno solo fino alla chiusura della pagina.`;
    }
    this.draw();
    this.render();
  }

  get importing(): boolean {
    return this.busy !== undefined;
  }

  async import(files: File[]): Promise<void> {
    if (this.busy || !files.length) return;
    const t0 = performance.now();
    this.message = undefined;
    this.only.clear();
    this.busy = 'Leggo i file…';
    this.render();
    try {
      const r = await runImport(files, (done, total) => {
        this.busy = `Leggo le tracce: ${num(done)} di ${num(total)}…`;
        this.render();
      });
      this.busy = 'Salvo nel browser…';
      this.render();
      const { merged, added, updated } = mergeActivities(new Map(this.list.map((a) => [a.id, a])), r.activities);
      try {
        await this.o.store.putMany(merged);
      } catch (e) {
        this.message = `Non salvate nel browser (${e instanceof Error ? e.message : e}): restano fino alla chiusura della pagina. `;
      }
      const byId = new Map(this.list.map((a) => [a.id, a]));
      for (const a of merged) byId.set(a.id, a);
      this.list = sortActivities([...byId.values()]);
      this.draw();
      const sec = (performance.now() - t0) / 1000;
      const s = sec < 1 ? 'meno di 1 s' : `${sec.toLocaleString('it-IT', { maximumFractionDigits: 1 })} s`;
      const parts = [
        `${num(added)} attività nuove${updated ? `, ${num(updated)} già presenti aggiornate` : ''} in ${s}.`,
        r.csvRows ? `Nomi e dati da activities.csv (${num(r.csvRows)} righe).` : '',
        r.skipped.length ? `${num(r.skipped.length)} file senza percorso GPS o non leggibili saltati${r.skipped.length <= 3 ? `: ${r.skipped.map((x) => `${x.file} (${x.reason})`).join(', ')}` : ''}.` : '',
      ].filter(Boolean);
      this.message = (this.message ?? '') + parts.join(' ');
      if (added && this.list.length === added) this.overlay.fit();
    } catch (e) {
      this.message = `Importazione non riuscita: ${e instanceof Error ? e.message : e}.`;
    } finally {
      this.busy = undefined;
    }
    this.render();
  }

  /** Sport scelto a mano per un'attività: si ridisegna col colore nuovo e si salva. */
  async setSport(id: string, sport: string): Promise<void> {
    const old = this.list.find((a) => a.id === id);
    if (!old) return;
    const next = { ...old, sport, sportByUser: true };
    this.list = this.list.map((a) => (a === old ? next : a));
    // Con un filtro attivo l'attività appena cambiata resta a schermo.
    if (this.only.size) this.only.add(sportCategory(sport));
    this.draw();
    try {
      await this.o.store.putMany([next]);
    } catch (e) {
      this.message = `Sport non salvato nel browser (${e instanceof Error ? e.message : e}): resta fino alla chiusura della pagina.`;
    }
    this.render();
  }

  /** Le attività che passano il filtro della legenda. */
  private get visible(): ImportedActivity[] {
    return filterByCategory(this.list, this.only);
  }

  private draw(): void {
    // Una categoria scelta che non ha più attività non deve nascondere tutto.
    for (const c of this.only) if (!this.list.some((a) => sportCategory(a.sport) === c)) this.only.delete(c);
    this.overlay.setActivities(this.visible);
  }

  /** Un tocco sulla legenda aggiunge o toglie una categoria dal filtro. */
  filter(category: SportCategory): void {
    if (!this.only.delete(category)) this.only.add(category);
    const open = this.overlay.selectedId;
    if (open !== null && !this.visible.some((a) => a.id === open)) this.overlay.forget(open);
    this.draw();
    this.render();
  }

  /** «Le mie attività» come scheda sulla mappa: dal menu, dall'etichetta in basso o dalla freccia di un'attività. */
  openPanel(current: string | null = null): void {
    if (!this.card) this.card = openBottomCard(this.o.map, this.o.panel.root, 'Le mie attività', this, () => (this.card = null), h('strong', { class: 'card-head' }, ['Le mie attività']));
    this.o.panel.reveal(current);
  }

  togglePanel(): void {
    if (this.card) this.card.close();
    else this.openPanel();
  }

  get count(): number {
    return this.list.length;
  }

  /** Inquadra una traccia dell'elenco e ne apre la scheda. */
  show(id: string): void {
    this.overlay.show(id);
  }

  /** Elimina una sola attività, dopo conferma. */
  async remove(id: string): Promise<void> {
    const a = this.list.find((x) => x.id === id);
    if (!a) return;
    const ok = await this.o.confirm({
      title: 'Eliminare questa attività?',
      body: [`«${a.name}» viene cancellata da questo browser. Il file originale non viene toccato: puoi importarlo di nuovo.`],
      confirm: 'Elimina',
    });
    if (!ok) return;
    try {
      await this.o.store.delete(id);
      this.message = `«${a.name}» eliminata.`;
    } catch (e) {
      this.message = `Eliminazione non riuscita: ${e instanceof Error ? e.message : e}.`;
      return this.render();
    }
    this.overlay.forget(id);
    this.list = this.list.filter((x) => x.id !== id);
    this.draw();
    this.render();
  }

  async clear(): Promise<void> {
    const ok = await this.o.confirm({
      title: 'Eliminare le attività importate?',
      body: [`Le ${num(this.list.length)} attività vengono cancellate da questo browser. I file originali non vengono toccati: puoi importarli di nuovo.`],
      confirm: 'Elimina',
    });
    if (!ok) return;
    try {
      await this.o.store.clear();
      this.message = 'Attività importate eliminate da questo browser.';
    } catch (e) {
      this.message = `Eliminazione non riuscita: ${e instanceof Error ? e.message : e}.`;
    }
    this.list = [];
    this.draw();
    this.render();
  }

  selectedTrack(): { name: string; coords: [number, number][] } | null {
    return this.overlay.selectedTrack();
  }

  fit(): void {
    this.overlay.fit();
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.overlay.setShow(show);
  }

  applyToStyle(): void {
    this.overlay.applyToStyle();
  }

  private render(): void {
    if (this.sized?.list !== this.list) this.sized = { list: this.list, chars: approxSize(this.list) };
    this.o.panel.render({ count: this.list.length, sizeChars: this.sized.chars, legend: categoryCounts(this.list), activities: this.visible, only: [...this.only], busy: this.busy, message: this.message });
    this.o.onChange?.();
  }
}
