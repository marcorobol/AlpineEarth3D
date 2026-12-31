import { normalizeSport, SPORT_CHOICES } from './sports';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import type * as maplibregl from 'maplibre-gl';
import { categoryCounts, filterByCategory, sportCategory, type ActivitySummary, type SportCategory } from '../strava/activities';
import type { MyActivitiesPanel } from '../ui/myActivitiesPanel';
import { trackLayerIds } from './layers';
import { importFiles, type ImportProgress, type ImportResult, type ImportedActivity, type UploadCandidate } from './importer';
import { TrackOverlay } from './overlay';
import { approxSize, mergeActivities, sortActivities, type ActivityStore } from './store';
import { LINKED_IDS, mergeRows, rowId, SOURCE_LABELS, splitRowId, type LinkedId, type SourceId } from './sources';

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

/** Una fonte collegata (Strava, Intervals.icu) con i propri dati e strati. */
export interface LinkedSource {
  readonly activities: ActivitySummary[];
  show(id: string): void;
  setShow(show: { tracks: boolean; heat: boolean }): void;
  setFilter(only: ReadonlySet<SportCategory>): void;
  closeCard(): void;
  bounds(): [number, number, number, number] | null;
  /** Attività importate da file, e se si vedono: chi ha le stesse non le mostra due volte. */
  setFiles?(list: ImportedActivity[], shown: boolean): void;
  /** Perché una fonte collegata non ha attività da mostrare. */
  readonly note?: string;
}

export interface MyActivitiesOptions {
  map: maplibregl.Map;
  panel: MyActivitiesPanel;
  store: ActivityStore;
  show: { tracks: boolean; heat: boolean };
  /** Fonti accese. */
  sources: Record<SourceId, boolean>;
  linked: Record<LinkedId, LinkedSource>;
  beforeLayer(): string | undefined;
  confirm(o: { title: string; body: string[]; confirm: string }): Promise<boolean>;
  onShare?(): void;
  /** Importazione riuscita: i file originali si possono caricare altrove. */
  onImported?(files: File[], uploads: UploadCandidate[]): void;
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
  private shown: { tracks: boolean; heat: boolean };
  private sources: Record<SourceId, boolean>;

  constructor(private readonly o: MyActivitiesOptions) {
    this.shown = o.show;
    this.sources = { ...o.sources };
    this.overlay = new TrackOverlay({ map: o.map, ids: MY_TRACKS_IDS, show: this.showFor('file'), beforeLayer: o.beforeLayer, onShare: o.onShare, sports: { choices: SPORT_CHOICES, set: (id, sport) => void this.setSport(id, sport) }, onList: (current) => this.openPanel(rowId('file', current)) });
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
    let uploads: UploadCandidate[] = [];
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
      uploads = r.uploads;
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
      if (added && this.list.length === added) this.fit();
    } catch (e) {
      this.message = `Importazione non riuscita: ${e instanceof Error ? e.message : e}.`;
    } finally {
      this.busy = undefined;
    }
    this.render();
    if (uploads.length) this.o.onImported?.(files, uploads);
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
    this.overlay.setActivities(this.visible);
  }

  /** Fonti che hanno attività: solo fra più di una si sceglie. */
  private get available(): SourceId[] {
    const out: SourceId[] = [];
    if (this.list.length) out.push('file');
    for (const id of LINKED_IDS) if (this.o.linked[id].activities.length) out.push(id);
    return out;
  }

  /** La fonte si vede? Se è l'unica con attività sì, qualunque fosse la casella. */
  private isOn(source: SourceId): boolean {
    return this.available.length < 2 || this.sources[source];
  }

  /** Le caselle delle etichette in basso. */
  get choices(): { id: SourceId; label: string; on: boolean }[] {
    const all = this.available;
    return all.length < 2 ? [] : all.map((id) => ({ id, label: id === 'file' ? 'File' : SOURCE_LABELS[id], on: this.sources[id] }));
  }

  private showFor(source: SourceId): { tracks: boolean; heat: boolean } {
    // Nel costruttore le attività non ci sono ancora: vale la scelta salvata.
    const on = this.overlay ? this.isOn(source) : this.sources[source];
    return { tracks: this.shown.tracks && on, heat: this.shown.heat && on };
  }

  /** Accende o spegne una fonte: le sue tracce, le sue righe e la sua parte di legenda. */
  setSource(source: SourceId, on: boolean): void {
    this.sources[source] = on;
    if (!on) {
      if (source !== 'file') this.o.linked[source].closeCard();
      else if (this.overlay.selectedId !== null) this.overlay.forget(this.overlay.selectedId);
    }
    this.setShow(this.shown);
    this.render();
  }

  /** Un tocco sulla legenda aggiunge o toglie una categoria dal filtro. */
  filter(category: SportCategory): void {
    if (!this.only.delete(category)) this.only.add(category);
    const open = this.overlay.selectedId;
    if (open !== null && !this.visible.some((a) => a.id === open)) this.overlay.forget(open);
    this.draw();
    for (const id of LINKED_IDS) this.o.linked[id].setFilter(this.only);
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

  /** Attività di tutte le fonti. */
  get count(): number {
    return LINKED_IDS.reduce((n, id) => n + this.o.linked[id].activities.length, this.list.length);
  }

  /** Inquadra una traccia dell'elenco (id di riga, con la fonte) e ne apre la scheda. */
  show(row: string): void {
    const { source, id } = splitRowId(row);
    if (source !== 'file') this.o.linked[source].show(id);
    else this.overlay.show(id);
  }

  /** Elimina una sola attività importata, dopo conferma. */
  async remove(row: string): Promise<void> {
    const { source, id } = splitRowId(row);
    if (source !== 'file') return;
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

  /** Inquadra le tracce delle fonti accese. */
  fit(): void {
    const boxes = [this.isOn('file') ? this.overlay.bounds() : null, ...LINKED_IDS.map((id) => (this.isOn(id) ? this.o.linked[id].bounds() : null))].filter((b) => b !== null);
    if (!boxes.length) return;
    const min = (i: number) => Math.min(...boxes.map((b) => b[i]));
    const max = (i: number) => Math.max(...boxes.map((b) => b[i]));
    this.o.map.fitBounds([min(0), min(1), max(2), max(3)], { padding: 60, pitch: Math.min(this.o.map.getPitch(), 50), duration: 1500, maxZoom: 15 });
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.shown = show;
    this.overlay.setShow(this.showFor('file'));
    for (const id of LINKED_IDS) this.o.linked[id].setShow(this.showFor(id));
  }

  applyToStyle(): void {
    this.overlay.applyToStyle();
  }

  /** Ridisegna il pannello (anche quando cambia la fonte collegata). */
  render(): void {
    if (this.sized?.list !== this.list) this.sized = { list: this.list, chars: approxSize(this.list) };
    for (const id of LINKED_IDS) this.o.linked[id].setFiles?.(this.list, this.sources.file);
    const on: [SourceId, ActivitySummary[]][] = [];
    if (this.isOn('file')) on.push(['file', this.list]);
    for (const id of LINKED_IDS) if (this.isOn(id)) on.push([id, this.o.linked[id].activities]);
    // Le fonti disponibili possono essere cambiate (importazione, collegamento, eliminazione).
    this.setShow(this.shown);
    const all = on.flatMap(([, l]) => l);
    // Una categoria scelta che non ha più attività non deve nascondere tutto.
    const gone = [...this.only].filter((c) => !all.some((a) => sportCategory(a.sport) === c));
    if (gone.length) {
      for (const c of gone) this.only.delete(c);
      this.draw();
      for (const id of LINKED_IDS) this.o.linked[id].setFilter(this.only);
    }
    this.o.panel.render({
      count: this.list.length,
      total: this.count,
      sizeChars: this.sized.chars,
      legend: categoryCounts(all),
      activities: mergeRows(on.map(([s, l]) => [s, filterByCategory(l, this.only)])),
      only: [...this.only],
      choices: this.choices,
      busy: this.busy,
      message: this.message ?? (this.count ? undefined : LINKED_IDS.map((id) => this.o.linked[id].note).find(Boolean)),
    });
    this.o.onChange?.();
  }
}
