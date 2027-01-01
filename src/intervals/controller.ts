import { Capacitor } from '@capacitor/core';
import { PUBLIC_APP_URL } from '../config/appLinks';
import { APP_MARK } from '../native/oauthReturn';
import type * as maplibregl from 'maplibre-gl';
import type { ImportedActivity, UploadCandidate } from '../activities/importer';
import { originalReader } from '../activities/importer';
import { trackLayerIds } from '../activities/layers';
import { TrackOverlay } from '../activities/overlay';
import { sortActivities, type ActivityStore } from '../activities/store';
import { filterByCategory, type SportCategory } from '../strava/activities';
import type { KeyValueStore } from '../strava/store';
import type { IntervalsPanel } from '../ui/intervalsPanel';
import { fileStartMs, planUpload, StartIndex, type IntervalsActivity } from './activities';
import { canUpload, IntervalsError, isIntervalsReturn, redirectUri, type IntervalsClient } from './api';

export const INTERVALS_IDS = trackLayerIds('intervals');
export const INTERVALS_DB = 'ae3d-intervals';
const SYNC_KEY = 'ae3d-intervals-sync';
/** Oltre questa età l'elenco si aggiorna all'apertura (è una sola richiesta, più una per ogni attività nuova). */
const REFRESH_MS = 12 * 3_600_000;
/** Dopo un caricamento Intervals.icu elabora i file: si aspetta un poco prima di rileggere l'elenco. */
const AFTER_UPLOAD_MS = 5000;
const PARALLEL = 3;
const SAVE_EVERY = 20;

export interface IntervalsControllerOptions {
  map: maplibregl.Map;
  panel: IntervalsPanel;
  client: IntervalsClient;
  store: ActivityStore<IntervalsActivity>;
  settings: KeyValueStore;
  show: { tracks: boolean; heat: boolean };
  beforeLayer(): string | undefined;
  confirm(o: { title: string; body: string[]; confirm: string; cancel?: string }): Promise<boolean>;
  onShare?(): void;
  onList?(current: string): void;
  onChange?(): void;
  /** Appena tornati da Intervals.icu, o caricamento avviato: il Menu mostra come va. */
  onAttention?(): void;
}

/** Esito dell'ultimo aggiornamento, conservato: spiega anche dopo un ricaricamento perché l'elenco è vuoto o corto. */
interface SyncInfo {
  at?: number;
  athlete?: string;
  /** Attività nell'elenco di Intervals.icu e, fra queste, quelle arrivate da Strava (illeggibili). */
  total?: number;
  strava?: number;
}

const num = (n: number) => n.toLocaleString('it-IT');
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Esegue `job` su ogni elemento, al più PARALLEL insieme; il primo errore ferma tutto. */
async function each<T>(list: T[], job: (x: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const work = async () => {
    while (!failed && next < list.length) {
      try {
        await job(list[next++]);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  // Tutti fermi prima di proseguire: nessuna richiesta resta in volo dopo l'errore.
  const results = await Promise.allSettled(Array.from({ length: PARALLEL }, work));
  const bad = results.find((r) => r.status === 'rejected');
  if (bad) throw bad.reason;
}

/**
 * Collega pannello, client e mappa: ritorno dall'autorizzazione, copia locale delle attività (IndexedDB), caricamento
 * dei file importati. Tutto fra il browser e Intervals.icu.
 */
export class IntervalsController {
  private list: IntervalsActivity[] = [];
  private readonly overlay: TrackOverlay;
  private only: ReadonlySet<SportCategory> = new Set();
  /** Attività importate da file (sempre) e se si vedono: le stesse non si disegnano due volte. */
  private files = new StartIndex<ImportedActivity>([]);
  private filesShown = false;
  private filesList?: ImportedActivity[];
  private busy?: string;
  private message?: string;
  private expired = false;
  private abort: AbortController | null = null;

  constructor(private readonly o: IntervalsControllerOptions) {
    this.overlay = new TrackOverlay({
      map: o.map,
      ids: INTERVALS_IDS,
      show: o.show,
      attribution: '<a href="https://intervals.icu/" target="_blank" rel="noopener">Intervals.icu</a>',
      beforeLayer: o.beforeLayer,
      onShare: o.onShare,
      onList: o.onList,
      origin: (id) => {
        const a = this.list.find((x) => x.id === id);
        const from = a && (a.device ?? (a.origin?.startsWith('GARMIN') ? 'Garmin' : undefined));
        return { href: `https://intervals.icu/activities/${encodeURIComponent(id)}`, label: 'Apri su Intervals.icu', ...(from ? { note: `Registrata con ${from}` } : {}) };
      },
    });
  }

  /** Da chiamare prima di Strava: il ritorno dall'autorizzazione si toglie subito dall'indirizzo. */
  async init(): Promise<void> {
    const login = isIntervalsReturn(location.search) ? this.o.client.finishLogin(location.search) : null;
    if (login) {
      const u = new URL(location.href);
      for (const k of ['code', 'scope', 'state', 'error']) u.searchParams.delete(k);
      u.hash = '';
      history.replaceState(history.state, '', u.href);
      // La vista di partenza: con hashchange MapLibre la applica.
      if (login.hash) location.hash = login.hash;
      this.busy = 'Collego Intervals.icu…';
      this.o.onAttention?.();
    }
    this.render();
    try {
      this.list = sortActivities(await this.o.store.all()) as IntervalsActivity[];
    } catch {
      // Archivio non disponibile: le attività si riscaricano.
    }
    this.changed();
    if (login) {
      const before = this.o.settings.getItem(SYNC_KEY);
      try {
        const auth = await login.auth;
        // Altro profilo: la copia precedente non è sua.
        if (before && (JSON.parse(before) as { athlete?: string }).athlete !== auth.athleteId) await this.clearLocal();
        this.expired = false;
        this.message = undefined;
      } catch (e) {
        this.busy = undefined;
        this.message = `Collegamento non riuscito: ${text(e)}.`;
        return this.render();
      }
      this.busy = undefined;
      return this.sync();
    }
    const { at = 0, total } = this.syncInfo;
    if (this.o.client.auth && (total === undefined || Date.now() - at > REFRESH_MS) && navigator.onLine !== false) await this.sync();
  }

  private get syncInfo(): SyncInfo {
    try {
      return JSON.parse(this.o.settings.getItem(SYNC_KEY) ?? '{}') as SyncInfo;
    } catch {
      return {};
    }
  }

  /** Perché mancano attività: quelle di Strava, quelle senza percorso, o un profilo vuoto. */
  get note(): string | undefined {
    const { total, strava = 0 } = this.syncInfo;
    if (!this.o.client.auth || total === undefined) return undefined;
    if (!total) return 'Su Intervals.icu non c’è ancora nessuna attività.';
    const bare = total - strava - this.list.filter((a) => a.polyline).length;
    return (
      [
        `Su Intervals.icu: ${num(total)} attività.`,
        strava ? `${num(strava)} da Strava: Strava non permette di leggerle da qui; per vederle importa l’archivio di Strava.` : '',
        bare > 0 ? `${num(bare)} senza percorso GPS.` : '',
      ]
        .filter(Boolean)
        .join(' ')
    );
  }

  async connect(upload: boolean): Promise<void> {
    try {
      // Nell'app il ritorno passa dal sito pubblico, che la riapre (native/oauthReturn.ts).
      const app = Capacitor.isNativePlatform();
      location.assign(await this.o.client.beginLogin(app ? PUBLIC_APP_URL : redirectUri(location), location.hash, upload, app ? APP_MARK : ''));
    } catch (e) {
      this.message = `Collegamento non riuscito: ${text(e)}.`;
      this.render();
    }
  }

  /** Rilegge l'elenco e chiede i percorsi che mancano. `note`: esito precedente da lasciare in vista. */
  async sync(note = ''): Promise<void> {
    if (!this.o.client.auth || this.busy) return;
    this.message = undefined;
    this.setBusy('Leggo l’elenco delle attività…');
    let missing = 0;
    try {
      const listed = await this.o.client.list();
      const old = new Map(this.list.map((a) => [a.id, a]));
      const next = new Map<string, IntervalsActivity>();
      const todo: IntervalsActivity[] = [];
      for (const { activity, hasTrack } of listed) {
        if (!hasTrack) continue;
        // Il percorso c'è già qui, scaricato prima o importato da file: non si chiede di nuovo.
        const known = old.get(activity.id) ?? this.files.find(activity.startMs);
        if (known) next.set(activity.id, { ...activity, polyline: known.polyline, points: known.points });
        else todo.push(activity);
      }
      for (const id of old.keys()) if (!listed.some((l) => l.hasTrack && l.activity.id === id)) await this.o.store.delete(id);
      await this.o.store.putMany([...next.values()]);
      this.list = sortActivities([...next.values()]) as IntervalsActivity[];
      this.changed();

      let done = 0;
      missing = todo.length;
      let batch: IntervalsActivity[] = [];
      const flush = async () => {
        const save = batch;
        batch = [];
        await this.o.store.putMany(save);
        this.list = sortActivities([...this.list, ...save]) as IntervalsActivity[];
        this.changed();
      };
      try {
        await each(todo, async (a) => {
          const full = { ...a, ...(await this.o.client.track(a.id)) };
          batch.push(full);
          missing--;
          this.setBusy(`Scarico i percorsi: ${num(++done)} di ${num(todo.length)}…`);
          if (batch.length >= SAVE_EVERY) await flush();
        });
      } finally {
        if (batch.length) await flush();
      }
      const info: SyncInfo = { at: Date.now(), athlete: this.o.client.auth?.athleteId, total: listed.length, strava: listed.filter((l) => l.activity.origin === 'STRAVA').length };
      this.o.settings.setItem(SYNC_KEY, JSON.stringify(info));
      this.message = note || undefined;
      this.o.onChange?.();
    } catch (e) {
      this.failed(e, 'Aggiornamento non completato', missing ? ` Percorsi mancanti: ${num(missing)}. Riprova con Aggiorna, riparte da qui.` : '');
      if (note) this.message = `${note} ${this.message}`;
    }
    this.setBusy(undefined);
  }

  private failed(e: unknown, what: string, more = ''): void {
    if (e instanceof IntervalsError && e.kind === 'auth') this.expired = true;
    const later = e instanceof IntervalsError && e.kind === 'rate' ? ': riprova fra 15 minuti o domani' : '';
    this.message = `${what}: ${text(e)}${later}.${more}`;
  }

  get canUpload(): boolean {
    return !this.expired && canUpload(this.o.client.auth?.scope ?? '');
  }

  /** Dopo un'importazione: propone di caricare su Intervals.icu i file che là mancano. */
  async offerUpload(files: File[], candidates: UploadCandidate[]): Promise<void> {
    if (!this.canUpload || !candidates.length) return;
    if (this.busy) {
      this.message = 'I file importati non sono stati proposti per il caricamento: un’altra operazione era in corso. Sceglili di nuovo quando è finita.';
      return this.render();
    }
    this.message = undefined;
    this.setBusy('Confronto con le attività già su Intervals.icu…');
    let plan;
    try {
      plan = planUpload(candidates, (await this.o.client.list()).map((l) => l.activity));
    } catch (e) {
      this.failed(e, 'Caricamento non avviato');
      return this.setBusy(undefined);
    }
    this.setBusy(undefined);
    const present = plan.present ? `${num(plan.present)} ${plan.present === 1 ? 'è già presente e si salta' : 'sono già presenti e si saltano'} (stessa ora di partenza).` : '';
    if (!plan.upload.length) {
      this.message = 'Le attività importate sono già tutte su Intervals.icu: niente da caricare.';
      return this.render();
    }
    const n = plan.upload.length;
    const ok = await this.o.confirm({
      title: 'Caricare anche su Intervals.icu?',
      body: [`${n === 1 ? 'Una attività viene inviata' : `${num(n)} attività vengono inviate`} al tuo profilo Intervals.icu con i file originali.${present ? ` ${present}` : ''}`, 'Per toglierle dopo devi eliminarle su Intervals.icu.'],
      confirm: n === 1 ? 'Carica' : `Carica ${num(n)} attività`,
      cancel: 'Non caricare',
    });
    if (ok) await this.upload(files, plan.upload);
  }

  private async upload(files: File[], list: UploadCandidate[]): Promise<void> {
    if (this.busy) return;
    const abort = (this.abort = new AbortController());
    this.o.onAttention?.();
    this.setBusy(`Carico: 0 di ${num(list.length)}…`);
    const read = originalReader(files);
    let created = 0;
    let same = 0;
    const refused: string[] = [];
    let stop = '';
    try {
      await each(list, async (c) => {
        abort.signal.throwIfAborted();
        let name = c.entry ?? files[c.file].name;
        try {
          const f = await read(c);
          name = f.name;
          if (await this.o.client.upload(f.data, f.name, { name: c.name, externalId: c.stravaId ? `strava-${c.stravaId}` : undefined }, abort.signal)) created++;
          else same++;
        } catch (e) {
          // Un file rifiutato o illeggibile non ferma gli altri; rete, limiti e permessi sì.
          if (abort.signal.aborted || (e instanceof IntervalsError && e.kind !== 'file')) throw e;
          refused.push(`${name} (${text(e)})`);
        }
        this.setBusy(`Carico: ${num(created + same + refused.length)} di ${num(list.length)}…`);
      });
    } catch (e) {
      if (abort.signal.aborted) stop = 'Caricamento interrotto.';
      else {
        this.failed(e, 'Caricamento interrotto');
        stop = this.message ?? '';
      }
    }
    this.abort = null;
    const left = list.length - created - same - refused.length;
    const note = [
      stop,
      `${num(created)} attività ${created === 1 ? 'caricata' : 'caricate'}${same ? `, ${num(same)} già presenti` : ''}.`,
      refused.length ? `${num(refused.length)} file non ${refused.length === 1 ? 'accettato' : 'accettati'}${refused.length <= 3 ? `: ${refused.join(', ')}` : ''}.` : '',
      left > 0 ? `${num(left)} da caricare: importa di nuovo gli stessi file, quelle già caricate si saltano.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    this.message = note;
    if (created && !this.expired) {
      this.setBusy('Aspetto che Intervals.icu elabori i file…');
      await new Promise((r) => setTimeout(r, AFTER_UPLOAD_MS));
      this.busy = undefined;
      return this.sync(note);
    }
    this.setBusy(undefined);
  }

  stopUpload(): void {
    this.abort?.abort();
  }

  async disconnect(): Promise<void> {
    if (this.busy) return;
    this.setBusy('Scollego…');
    const ok = await this.o.client.disconnect();
    await this.clearLocal();
    this.expired = false;
    this.message = ok
      ? 'Scollegato: autorizzazione revocata e attività di Intervals.icu cancellate da questo browser.'
      : 'Codice di accesso e attività cancellati da questo browser; la revoca non è stata confermata: puoi farla dalle impostazioni di Intervals.icu.';
    this.setBusy(undefined);
  }

  private async clearLocal(): Promise<void> {
    this.o.settings.removeItem(SYNC_KEY);
    this.list = [];
    try {
      await this.o.store.clear();
    } catch {
      // archivio non disponibile: non c'è nulla da cancellare
    }
    this.changed();
  }

  /** Le attività con percorso, senza quelle che si vedono già come file importati. */
  get activities(): IntervalsActivity[] {
    return this.list.filter((a) => a.polyline && !(this.filesShown && this.files.find(a.startMs)));
  }

  /** Attività importate da file, e se si vedono. */
  setFiles(list: ImportedActivity[], shown: boolean): void {
    if (list === this.filesList && shown === this.filesShown) return;
    this.filesList = list;
    this.files = new StartIndex(list.map((value) => ({ ms: fileStartMs(value), value })));
    this.filesShown = shown;
    this.draw();
  }

  setFilter(only: ReadonlySet<SportCategory>): void {
    this.only = new Set(only);
    this.draw();
  }

  private draw(): void {
    const shown = filterByCategory(this.activities, this.only);
    const open = this.overlay.selectedId;
    if (open !== null && !shown.some((a) => a.id === open)) this.overlay.forget(open);
    this.overlay.setActivities(shown);
  }

  private changed(): void {
    this.draw();
    this.render();
    this.o.onChange?.();
  }

  closeCard(): void {
    if (this.overlay.selectedId !== null) this.overlay.forget(this.overlay.selectedId);
  }

  show(id: string): void {
    this.overlay.show(id);
  }

  bounds(): [number, number, number, number] | null {
    return this.overlay.bounds();
  }

  selectedTrack(): { name: string; coords: [number, number][] } | null {
    return this.overlay.selectedTrack();
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.overlay.setShow(show);
  }

  applyToStyle(): void {
    this.overlay.applyToStyle();
  }

  private setBusy(busy: string | undefined): void {
    this.busy = busy;
    this.render();
  }

  private render(): void {
    const auth = this.o.client.auth;
    const common = { busy: this.busy, message: this.message };
    this.o.panel.render(
      auth
        ? { kind: 'connected', name: auth.name, count: this.list.filter((a) => a.polyline).length, syncedAt: this.syncInfo.at, note: this.note, canUpload: this.canUpload, uploading: this.abort !== null, expired: this.expired, ...common }
        : { kind: 'disconnected', ...common },
    );
  }
}
