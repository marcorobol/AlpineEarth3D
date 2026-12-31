/**
 * Importazione delle proprie attività da file, tutta nel browser (di solito in un Web Worker, importWorker.ts):
 * archivio Strava (.zip con activities.csv e la cartella activities/), oppure singoli GPX, TCX, FIT, anche .gz.
 * Nessun dato lascia il dispositivo.
 *
 * Per ogni traccia: punti → misure (distanza, dislivello, tempo in movimento) → Douglas-Peucker a 5 m →
 * polilinea codificata. Dove c'è activities.csv, nome, sport, distanza, dislivello e tempo vengono da lì.
 */
import type { ActivitySummary } from '../strava/activities';
import { encodePolyline } from '../strava/polyline';
import { baseName, parseCsvDate, stravaCsvIndex, type CsvActivity } from './csv';
import { maybeGunzip } from './decompress';
import { parseFit } from './fit';
import { elevationGainM, lengthM, movingTimeS, simplify } from './geo';
import { normalizeSport } from './sports';
import type { RawTrack } from './track';
import { parseGpx, parseTcx } from './xml';
import { readZipEntry, readZipIndex } from './zip';

export interface ImportedActivity extends ActivitySummary {
  id: string;
  /** Nome del file di origine (senza cartelle). */
  file: string;
  /** Punti salvati dopo la semplificazione. */
  points: number;
  /** Sport scelto a mano nella scheda: una nuova importazione non lo cambia. */
  sportByUser?: boolean;
}

/** File di traccia che si può caricare altrove com'è (Intervals.icu), anche senza percorso GPS. */
export interface UploadCandidate {
  /** Posizione fra i file scelti; `entry` è il percorso dentro lo zip. */
  file: number;
  entry?: string;
  startMs: number;
  name?: string;
  stravaId?: number;
}

export interface ImportResult {
  uploads: UploadCandidate[];
  activities: ImportedActivity[];
  skipped: { file: string; reason: string }[];
  /** Righe di activities.csv lette (0 se non c'era). */
  csvRows: number;
}

export type ImportProgress = (done: number, total: number) => void;

/** Tolleranza della semplificazione: sotto il pixel fino a z16 circa, e ben dentro l'errore del GPS. */
export const SIMPLIFY_M = 5;

const TRACK_RE = /\.(gpx|tcx|fit)(\.gz)?$/i;

export const isTrackFile = (name: string): boolean => TRACK_RE.test(name);
export const isImportable = (name: string): boolean => isTrackFile(name) || /\.zip$/i.test(name) || /(^|[\\/])activities\.csv$/i.test(name);

/** Ora locale del browser scritta come ISO con "Z", lo stesso formato di start_date_local di Strava. */
export function localStamp(ms: number): string {
  const off = new Date(ms).getTimezoneOffset() * 60_000;
  return new Date(ms - off).toISOString().slice(0, 19) + 'Z';
}

export async function parseTrackFile(name: string, data: Uint8Array): Promise<RawTrack> {
  const bytes = await maybeGunzip(data);
  const ext = /\.(gpx|tcx|fit)(\.gz)?$/i.exec(name)?.[1].toLowerCase();
  if (ext === 'fit') return parseFit(bytes);
  const text = new TextDecoder().decode(bytes);
  if (ext === 'tcx') return parseTcx(text);
  return parseGpx(text);
}

/** Valore tra i candidati più vicino alla distanza misurata sulla traccia (colonne ripetute, km o m). */
function pickDistance(candidates: (number | undefined)[], measured: number): number {
  let best = measured;
  let bestErr = Math.log(1.4);
  for (const c of candidates) {
    if (c === undefined || !(c > 0) || !(measured > 0)) continue;
    const err = Math.abs(Math.log(c / measured));
    if (err < bestErr) {
      best = c;
      bestErr = err;
    }
  }
  return best;
}

/** Partenza, ms Unix: dai punti, dal riassunto del dispositivo o da activities.csv; NaN se non si sa. */
function startOf(raw: RawTrack, csv?: CsvActivity): number {
  return raw.points.find((p) => Number.isFinite(p[3]))?.[3] ?? raw.summary?.startMs ?? parseCsvDate(csv?.date);
}

/** Da traccia (e riga di activities.csv) ad attività da salvare; null se non ha almeno due punti GPS. */
export function buildActivity(file: string, raw: RawTrack, csv?: CsvActivity): ImportedActivity | null {
  const pts = raw.points;
  if (pts.length < 2) return null;
  const startMs = startOf(raw, csv);
  const measured = lengthM(pts);
  const gain = csv?.gainM ?? raw.summary?.gainM ?? elevationGainM(pts);
  const moving = csv?.movingS ?? raw.summary?.movingS ?? (movingTimeS(pts) || csv?.elapsedS.at(-1));
  const line = simplify(pts, SIMPLIFY_M);
  return {
    // Stessa attività importata di nuovo (anche da un altro formato): stesso id, si sostituisce.
    id: Number.isFinite(startMs) ? `t${Math.round(startMs / 1000)}` : `f${file}`,
    ...(csv?.stravaId ? { stravaId: csv.stravaId } : {}),
    name: csv?.name || raw.name || file.replace(/\.(gpx|tcx|fit)(\.gz)?$/i, ''),
    sport: normalizeSport(csv?.type ?? raw.sport),
    start: Number.isFinite(startMs) ? localStamp(startMs) : '',
    distanceM: Math.round(pickDistance([...(csv?.distances ?? []), raw.summary?.distanceM], measured)),
    gainM: Number.isFinite(gain) ? Math.round(gain) : 0,
    movingS: Math.round(moving && Number.isFinite(moving) ? moving : 0),
    polyline: encodePolyline(line),
    file,
    points: line.length,
  };
}

interface Source {
  name: string;
  file: number;
  entry?: string;
  read(): Promise<Uint8Array>;
}

type NamedBlob = Blob & { name: string };

/** Legge file scelti dall'utente (zip, tracce, activities.csv) e restituisce le attività con percorso. */
export async function importFiles(files: NamedBlob[], onProgress?: ImportProgress, concurrency = 4): Promise<ImportResult> {
  const sources: Source[] = [];
  const csvTexts: string[] = [];
  const skipped: ImportResult['skipped'] = [];
  for (const [file, f] of files.entries()) {
    if (/\.zip$/i.test(f.name)) {
      let entries;
      try {
        entries = await readZipIndex(f);
      } catch (e) {
        skipped.push({ file: f.name, reason: e instanceof Error ? e.message : String(e) });
        continue;
      }
      for (const e of entries) {
        if (e.name.endsWith('/')) continue;
        if (/(^|\/)activities\.csv$/i.test(e.name)) csvTexts.push(new TextDecoder().decode(await readZipEntry(f, e)));
        else if (isTrackFile(e.name)) sources.push({ name: baseName(e.name), file, entry: e.name, read: () => readZipEntry(f, e) });
      }
    } else if (/(^|[\\/])activities\.csv$/i.test(f.name)) csvTexts.push(await f.text());
    else if (isTrackFile(f.name)) sources.push({ name: baseName(f.name), file, read: async () => new Uint8Array(await f.arrayBuffer()) });
    else skipped.push({ file: f.name, reason: 'formato non supportato' });
  }
  const csv = new Map<string, CsvActivity>();
  for (const t of csvTexts) for (const [k, v] of stravaCsvIndex(t)) csv.set(k, v);

  const activities: ImportedActivity[] = [];
  const uploads: UploadCandidate[] = [];
  let done = 0;
  let next = 0;
  onProgress?.(0, sources.length);
  const work = async () => {
    while (next < sources.length) {
      const s = sources[next++];
      try {
        const row = csv.get(s.name);
        const raw = await parseTrackFile(s.name, await s.read());
        const startMs = startOf(raw, row);
        const name = row?.name || raw.name;
        if (Number.isFinite(startMs)) uploads.push({ file: s.file, startMs, ...(s.entry ? { entry: s.entry } : {}), ...(name ? { name } : {}), ...(row?.stravaId ? { stravaId: row.stravaId } : {}) });
        const a = buildActivity(s.name, raw, row);
        if (a) activities.push(a);
        else skipped.push({ file: s.name, reason: 'senza percorso GPS' });
      } catch (e) {
        skipped.push({ file: s.name, reason: e instanceof Error ? e.message : String(e) });
      }
      onProgress?.(++done, sources.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, work));
  return { activities, uploads, skipped, csvRows: csv.size };
}

/** Rilegge i file originali di un'importazione, uno alla volta (l'indice di ogni zip si legge una volta sola). */
export function originalReader(files: NamedBlob[]): (c: UploadCandidate) => Promise<{ name: string; data: Blob }> {
  const zips = new Map<number, ReturnType<typeof readZipIndex>>();
  return async (c) => {
    const f = files[c.file];
    if (!c.entry) return { name: f.name, data: f };
    let index = zips.get(c.file);
    if (!index) zips.set(c.file, (index = readZipIndex(f)));
    const e = (await index).find((x) => x.name === c.entry);
    if (!e) throw new Error('file non trovato nell’archivio');
    return { name: c.entry.split('/').pop()!, data: new Blob([(await readZipEntry(f, e)) as Uint8Array<ArrayBuffer>]) };
  };
}
