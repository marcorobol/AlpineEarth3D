/** Mappe meteo di Open-Meteo (file «om» su S3): parti pure (modelli, istanti, frecce del vento). */
export const DATA_URL = 'https://openmeteo.s3.amazonaws.com/data_spatial';

export interface Model {
  id: string;
  label: string;
  /** Il modello distingue la neve dalla pioggia. */
  snow: boolean;
  /** Il modello dà il codice del tempo (temporale e nebbia nei simboli). */
  codes?: boolean;
  /** Il modello dà lo spessore della neve al suolo. */
  depth?: boolean;
  /** Il modello dà zero termico e quota neve. */
  heights?: boolean;
  /** Con `heights`, ma solo la quota neve. */
  noFreezing?: boolean;
  /** Il modello dà nuvole basse e CAPE. */
  convection?: boolean;
  /** Zona in cui si propone [O, S, E, N]; senza, ovunque. */
  area?: [number, number, number, number];
}

/** Copertura verificata il 2026-12-25 (Alpi: ICON 2I e ICON-CH2; Lyngen: MET Nordic); ECMWF è globale, maglia 9 km. */
export const MODELS: Model[] = [
  { id: 'italia_meteo_arpae_icon_2i', label: 'ICON 2I · 3 giorni', heights: true, convection: true, depth: true, snow: true, codes: true, area: [3, 42, 18, 50] },
  { id: 'meteoswiss_icon_ch2', label: 'ICON-CH2 · 5 giorni', heights: true, convection: true, depth: true, snow: false, area: [3, 42, 18, 50] },
  // La più fine sulle Alpi, ma solo per il giorno dopo (34 istanti il 2026-12-30).
  { id: 'meteoswiss_icon_ch1', label: 'ICON-CH1 · 1 km, 33 ore', heights: true, convection: true, depth: true, snow: false, area: [3, 42, 18, 50] },
  // AROME di GeoSphere Austria (C-LAEF, CC BY 4.0), 1 km: griglia 43–51,5° N, 5–22,6° E (verificato il 2026-12-30).
  // Il suo codice del tempo non si usa: dava pioggia che gela (66) con +2 °C (Val Sarentino, 2026-12-30).
  { id: 'geosphere_claef_austria', label: 'AROME Austria · 1 km, 61 ore', heights: true, noFreezing: true, convection: true, snow: true, area: [5.1, 43.1, 22.5, 51.4] },
  { id: 'metno_nordic_pp', label: 'MET Nordic · 1 km', snow: false, area: [3, 54, 33, 73] },
  { id: 'ecmwf_ifs', label: 'ECMWF · 9 km', convection: true, depth: true, snow: true },
];

/** Il tempo significativo del modello si disegna sul terreno (phaseTiles.ts): quota neve, puntini per le nubi basse. */
export const drawsOnTerrain = (m: Model): boolean => Boolean(m.heights || m.convection);

/** Modelli da proporre nel punto, il preferito per primo. */
export const modelsAt = (lng: number, lat: number): Model[] => MODELS.filter((m) => !m.area || (lng >= m.area[0] && lat >= m.area[1] && lng <= m.area[2] && lat <= m.area[3]));

type Box = [number, number, number, number];

export const contains = (outer: Box, inner: Box): boolean => inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];

/**
 * La vista [O, S, E, N] allargata di `margin` per lato, entro i limiti del mondo: con il margine i piccoli spostamenti
 * non ricaricano.
 */
export function padded([w, s, e, n]: Box, margin = 0.2): Box {
  const x = (e - w) * margin;
  const y = (n - s) * margin;
  return [Math.max(-180, w - x), Math.max(-85, s - y), Math.min(180, e + x), Math.min(85, n + y)];
}

const S3 = 'https://openmeteo.s3.amazonaws.com';

/** Indirizzo di una variabile in un istante (`base`: file della corsa o `latest.json` con il passo). */
export const fieldUrl = (base: string, variable: string): string => `${base}${base.includes('?') ? '&' : '?'}variable=${variable}`;

export interface Step {
  time: Date;
  base: string;
  /** File datato dell'istante (lo stesso che `base` risolve): per scaricarlo in anticipo. */
  file: string;
}

export interface DaySteps {
  /** `AAAA-MM-GG` nell'ora del dispositivo. */
  date: string;
  steps: Step[];
}

export interface Latest {
  reference_time: string;
  valid_times: string[];
}

const pad = (n: number): string => String(n).padStart(2, '0');
export const localDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** File di una corsa del modello per un istante. */
export function runFile(model: string, run: Date, time: Date): string {
  const day = run.toISOString().slice(0, 10).replaceAll('-', '/');
  const hhmm = (d: Date): string => d.toISOString().slice(11, 16).replace(':', '');
  return `${DATA_URL}/${model}/${day}/${hhmm(run)}Z/${time.toISOString().slice(0, 10)}T${hhmm(time)}.om`;
}

/** Corse presenti in un giorno (UTC) dell'archivio. */
export async function runsOfDay(model: string, day: Date, fetchFn: typeof fetch = fetch): Promise<Date[]> {
  const d = day.toISOString().slice(0, 10);
  const res = await fetchFn(`${S3}/?list-type=2&prefix=data_spatial/${model}/${d.replaceAll('-', '/')}/&delimiter=/`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return [...(await res.text()).matchAll(/\/(\d{2})(\d{2})Z\/<\/Prefix>/g)].map((m) => new Date(`${d}T${m[1]}:${m[2]}:00Z`));
}

/** Giorni mostrati al più dopo ieri (ECMWF arriva a 15). */
export const MAX_DAYS = 7;

/**
 * Istanti da mostrare, per giorno, da ieri: le ore passate vengono dalla corsa emessa subito prima (una previsione a
 * brevissimo termine, non una misura; la corsa stessa non ha le somme di pioggia alla sua ora), le altre dall'ultima.
 */
export function stepsByDay(model: string, latest: Latest, runs: Date[], now: number): DaySteps[] {
  const reference = new Date(latest.reference_time).getTime();
  const start = new Date(now);
  start.setDate(start.getDate() - 1);
  start.setHours(0, 0, 0, 0);
  const sorted = [...runs].sort((a, b) => a.getTime() - b.getTime());
  const steps: Step[] = [];
  for (let t = start.getTime(); t <= reference; t += 3_600_000) {
    const run = sorted.filter((r) => r.getTime() < t).at(-1);
    if (run) steps.push({ time: new Date(t), base: runFile(model, run, new Date(t)), file: runFile(model, run, new Date(t)) });
  }
  latest.valid_times.forEach((v, i) => {
    const time = new Date(v);
    if (time.getTime() > reference && time.getTime() >= start.getTime()) steps.push({ time, base: `${DATA_URL}/${model}/latest.json?time_step=valid_times_${i}`, file: runFile(model, new Date(reference), time) });
  });
  const out: DaySteps[] = [];
  for (const s of steps) {
    const date = localDate(s.time);
    if (out.at(-1)?.date !== date) out.push({ date, steps: [] });
    out.at(-1)!.steps.push(s);
  }
  return out.slice(0, MAX_DAYS + 1);
}

/** Velocità (km/h) a cui la freccia è più lunga (un passo di griglia e mezzo: con frecce fitte resta leggibile la differenza). */
export const FULL_ARROW_KMH = 100;
export const FULL_ARROW_STEPS = 2.3;
/** Lunghezza (passi di griglia) con vento quasi nullo: più corta, la freccia sembra una macchia. */
export const MIN_ARROW_STEPS = 0.35;

/**
 * Freccia del vento come linee: lunghezza proporzionale alla velocità (0–100 km/h su un passo di griglia), punta verso
 * dove va il vento (`from` è la direzione di provenienza, gradi da nord).
 */
export function arrowLines(lng: number, lat: number, kmh: number, from: number, spacingM: number): [number, number][][] {
  const length = spacingM * (MIN_ARROW_STEPS + (Math.min(kmh, FULL_ARROW_KMH) / FULL_ARROW_KMH) * (FULL_ARROW_STEPS - MIN_ARROW_STEPS));
  const to = ((from + 180) * Math.PI) / 180;
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const at = (dist: number, angle: number, x: number, y: number): [number, number] => [x + Math.sin(angle) * dist * mLng, y + Math.cos(angle) * dist * mLat];
  const tail = at(-length / 2, to, lng, lat);
  const tip = at(length / 2, to, lng, lat);
  const head = Math.min(length * 0.35, spacingM * 0.32);
  return [
    [tail, tip],
    [at(head, to + (150 * Math.PI) / 180, tip[0], tip[1]), tip, at(head, to - (150 * Math.PI) / 180, tip[0], tip[1])],
  ];
}

/**
 * Reticolo di punti a passo costante **sullo schermo** (coordinate Mercatore) attorno a `center`, fisso rispetto al
 * mondo, così le frecce non saltano spostando la mappa. `spacingM`: il passo in metri alla latitudine di ciascun punto;
 * con un passo unico preso al centro, da lontano le frecce alle alte latitudini diventavano lunghissime.
 */
export function arrowGrid(center: { lng: number; lat: number }, zoom: number, stepPx: number, half: number): { at: [number, number]; spacingM: number }[] {
  const cell = stepPx / (512 * 2 ** zoom);
  const x0 = Math.round((center.lng + 180) / 360 / cell);
  const y0 = Math.round((1 - Math.asinh(Math.tan((center.lat * Math.PI) / 180)) / Math.PI) / 2 / cell);
  const out: { at: [number, number]; spacingM: number }[] = [];
  for (let j = -half; j <= half; j++) {
    const y = (y0 + j) * cell;
    if (y <= 0 || y >= 1) continue;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
    const spacingM = cell * 40_075_016.7 * Math.cos((lat * Math.PI) / 180);
    // A zoom minimo il mondo si ripete: non oltre un giro, per non mettere due frecce nello stesso posto.
    for (let i = -half; i <= half; i++) if (Math.abs(i * cell) <= 0.5) out.push({ at: [(x0 + i) * cell * 360 - 180, lat], spacingM });
  }
  return out;
}

export const wrapLng = (lng: number): number => ((((lng + 180) % 360) + 360) % 360) - 180;
