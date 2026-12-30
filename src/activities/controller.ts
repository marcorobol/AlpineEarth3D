import { normalizeSport, SPORT_CHOICES } from './sports';
import { activityList, PAGE } from '../ui/activityList';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import type * as maplibregl from 'maplibre-gl';
import { categoryCounts } from '../strava/activities';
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
}

const num = (n: number) => n.toLocaleString('it-IT');

/** "Le mie attività": tracce importate da file, salvate in IndexedDB, disegnate come quelle di Strava. */
export class MyActivitiesController {
  private list: ImportedActivity[] = [];
  private busy?: string;
  private message?: string;
  private readonly overlay: TrackOverlay;
  private sized?: { list: ImportedActivity[]; chars: number };
  /** Elenco aperto come scheda sulla mappa (dalla freccia di un'attività). */
  private listCard: { card: OpenCard; body: HTMLElement; shown: number; current: string } | null = null;

  constructor(private readonly o: MyActivitiesOptions) {
    this.overlay = new TrackOverlay({ map: o.map, ids: MY_TRACKS_IDS, show: o.show, beforeLayer: o.beforeLayer, onShare: o.onShare, sports: { choices: SPORT_CHOICES, set: (id, sport) => void this.setSport(id, sport) }, onList: (current) => this.openList(current) });
    closeOnOtherCard(this, () => this.listCard?.card.close());
  }

  async init(): Promise<void> {
    try {
      // Lo sport si normalizza di nuovo alla lettura: le attività salvate prima degli alias nuovi (es. «Sci fuori pista»)
      // avevano il nome originale e finivano in «Altro».
      this.list = sortActivities((await this.o.store.all()).map((a) => ({ ...a, sport: normalizeSport(a.sport) })));
    } catch (e) {
      this.message = `Archivio del browser non disponibile: ${e instanceof Error ? e.message : e}. Le attività importate resteranno solo fino alla chiusura della pagina.`;
    }
    this.overlay.setActivities(this.list);
    this.render();
  }

  get importing(): boolean {
    return this.busy !== undefined;
  }

  async import(files: File[]): Promise<void> {
    if (this.busy || !files.length) return;
    const t0 = performance.now();
    this.message = undefined;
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
      this.overlay.setActivities(this.list);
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
    this.overlay.setActivities(this.list);
    try {
      await this.o.store.putMany([next]);
    } catch (e) {
      this.message = `Sport non salvato nel browser (${e instanceof Error ? e.message : e}): resta fino alla chiusura della pagina.`;
    }
    this.render();
  }

  /** L'elenco delle attività al posto della scheda di una, per passare da una traccia all'altra. */
  private openList(current: string): void {
    const at = this.list.findIndex((a) => a.id === current);
    const body = h('div', { class: 'strava-pop' });
    const card = openBottomCard(this.o.map, body, 'Le mie attività', this, () => (this.listCard = null));
    // Tante righe quante bastano a comprendere quella da cui si viene.
    this.listCard = { card, body, shown: Math.max(PAGE, Math.ceil((at + 1) / PAGE) * PAGE), current };
    this.paintList();
    body.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  }

  private paintList(): void {
    const l = this.listCard;
    if (!l) return;
    if (!this.list.length) return l.card.close();
    l.body.replaceChildren(
      h('strong', { class: 'card-title' }, ['Le mie attività']),
      ...activityList(this.list, {
        show: (id) => this.show(id),
        remove: (id) => void this.remove(id),
        shown: l.shown,
        more: () => {
          l.shown += PAGE;
          this.paintList();
        },
        current: l.current,
      }),
    );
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
    this.overlay.setActivities(this.list);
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
    this.overlay.setActivities([]);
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
    this.paintList();
    this.o.panel.render({ count: this.list.length, sizeChars: this.sized.chars, legend: categoryCounts(this.list), activities: this.list, busy: this.busy, message: this.message });
  }
}
