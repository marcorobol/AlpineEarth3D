/**
 * Attività di Intervals.icu → attività salvate nel browser, e confronto per ora di partenza (funzioni pure, testate).
 * Dall'elenco si tengono i pochi campi mostrati; il percorso arriva da `/activity/{id}/map` (una richiesta per attività).
 */
import { simplify } from '../activities/geo';
import { localStamp, SIMPLIFY_M, type ImportedActivity, type UploadCandidate } from '../activities/importer';
import { normalizeSport } from '../activities/sports';
import { encodePolyline } from '../strava/polyline';

export interface IntervalsActivity extends ImportedActivity {
  /** Partenza, ms Unix (`start_date`); assente se l'API non la dà. */
  startMs?: number;
  /** Dispositivo e provenienza dichiarati dall'API: i termini chiedono di conservarli e mostrarli (es. Garmin). */
  device?: string;
  origin?: string;
}

/** Voce dell'elenco: i dati senza percorso, e se il percorso si può chiedere. */
export interface ListedActivity {
  activity: IntervalsActivity;
  hasTrack: boolean;
}

/** Campi chiesti all'elenco. */
export const LIST_FIELDS = ['id', 'name', 'type', 'start_date', 'start_date_local', 'distance', 'total_elevation_gain', 'moving_time', 'source', 'device_name', 'stream_types'] as const;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** Riga dell'elenco dell'API; null se non è riconoscibile. */
export function fromList(raw: unknown): ListedActivity | null {
  const a = raw as Record<string, unknown> | null;
  const id = typeof a?.id === 'number' ? String(a.id) : str(a?.id);
  if (!a || !id) return null;
  const startMs = Date.parse(str(a.start_date) ?? '');
  const local = str(a.start_date_local);
  const origin = str(a.source);
  // Se l'elenco dei dati registrati manca, si prova a chiedere il percorso di ciò che ha una distanza.
  const gps = Array.isArray(a.stream_types) ? (a.stream_types as unknown[]).includes('latlng') : num(a.distance) > 0;
  const device = str(a.device_name);
  return {
    activity: {
      id,
      name: str(a.name) ?? 'Attività',
      sport: normalizeSport(str(a.type)),
      // Come start_date_local di Strava: ora locale scritta con una "Z".
      start: local ? `${local.slice(0, 19)}Z` : Number.isFinite(startMs) ? localStamp(startMs) : '',
      ...(Number.isFinite(startMs) ? { startMs } : {}),
      distanceM: num(a.distance),
      gainM: num(a.total_elevation_gain),
      movingS: num(a.moving_time),
      polyline: '',
      file: '',
      points: 0,
      ...(device ? { device } : {}),
      ...(origin ? { origin } : {}),
    },
    // Le attività arrivate da Strava nell'API sono voci vuote: il percorso non si può avere.
    hasTrack: origin !== 'STRAVA' && gps,
  };
}

/** Percorso di `/activity/{id}/map` (`latlngs`: [lat, lng], con buchi null) semplificato come quelli importati da file. */
export function trackFromMap(raw: unknown): { polyline: string; points: number } {
  const list = (raw as { latlngs?: unknown } | null)?.latlngs;
  const pts: [number, number][] = [];
  if (Array.isArray(list))
    for (const p of list as unknown[]) if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && !(p[0] === 0 && p[1] === 0)) pts.push([p[1] as number, p[0] as number]);
  if (pts.length < 2) return { polyline: '', points: 0 };
  const line = simplify(pts, SIMPLIFY_M);
  return { polyline: encodePolyline(line), points: line.length };
}

/** Due registrazioni della stessa attività possono partire con qualche secondo di differenza. */
export const SAME_START_MS = 120_000;

/** Partenza di un'attività importata da file: sta nel suo id (`t<secondi>`). */
export function fileStartMs(a: { id: string }): number | undefined {
  const m = /^t(-?\d+)$/.exec(a.id);
  return m ? Number(m[1]) * 1000 : undefined;
}

/** Cerca per ora di partenza, con tolleranza. */
export class StartIndex<T> {
  private readonly items: { ms: number; value: T }[];

  constructor(list: { ms: number | undefined; value: T }[]) {
    this.items = list.filter((x): x is { ms: number; value: T } => x.ms !== undefined && Number.isFinite(x.ms)).sort((a, b) => a.ms - b.ms);
  }

  find(ms: number | undefined): T | undefined {
    if (ms === undefined) return undefined;
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.items[mid].ms < ms - SAME_START_MS) lo = mid + 1;
      else hi = mid;
    }
    return lo < this.items.length && this.items[lo].ms <= ms + SAME_START_MS ? this.items[lo].value : undefined;
  }
}

/**
 * File da caricare davvero: senza quelli già presenti su Intervals.icu (che riconosce solo i file identici: la stessa
 * attività arrivata da Garmin e dall'archivio di Strava si conterebbe due volte) e senza ripetizioni fra i file scelti.
 */
export function planUpload(candidates: UploadCandidate[], remote: IntervalsActivity[]): { upload: UploadCandidate[]; present: number } {
  const utc = new StartIndex(remote.map((a) => ({ ms: a.startMs, value: true })));
  // Senza ora UTC (voci vuote di Strava) resta l'ora locale.
  const local = new StartIndex(remote.filter((a) => a.startMs === undefined).map((a) => ({ ms: Date.parse(a.start), value: true })));
  const upload: UploadCandidate[] = [];
  let last = -Infinity;
  for (const c of [...candidates].sort((a, b) => a.startMs - b.startMs)) {
    if (utc.find(c.startMs) || local.find(Date.parse(localStamp(c.startMs))) || c.startMs - last <= SAME_START_MS) continue;
    last = c.startMs;
    upload.push(c);
  }
  // Prima le più recenti: se ci si ferma a metà, restano fuori le più vecchie.
  return { upload: upload.reverse(), present: candidates.length - upload.length };
}
