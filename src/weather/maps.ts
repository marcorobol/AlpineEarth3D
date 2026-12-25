/** Mappe meteo di Open-Meteo (file «om» su S3): parti pure (modelli, istanti, frecce del vento). */
export const DATA_URL = 'https://openmeteo.s3.amazonaws.com/data_spatial';

export interface Model {
  id: string;
  label: string;
  /** Il modello distingue la neve dalla pioggia. */
  snow: boolean;
  /** Zona in cui si propone [O, S, E, N]; senza, ovunque. */
  area?: [number, number, number, number];
}

/** Copertura verificata il 2026-12-25 (Alpi: ICON 2I e ICON-CH2; Lyngen: MET Nordic); ECMWF è globale, maglia 9 km. */
export const MODELS: Model[] = [
  { id: 'italia_meteo_arpae_icon_2i', label: 'ICON 2I · 3 giorni', snow: true, area: [3, 42, 18, 50] },
  { id: 'meteoswiss_icon_ch2', label: 'ICON-CH2 · 5 giorni', snow: false, area: [3, 42, 18, 50] },
  { id: 'metno_nordic_pp', label: 'MET Nordic · 1 km', snow: false, area: [3, 54, 33, 73] },
  { id: 'ecmwf_ifs', label: 'ECMWF · 9 km', snow: true },
];

/** Modelli da proporre nel punto, il preferito per primo. */
export const modelsAt = (lng: number, lat: number): Model[] => MODELS.filter((m) => !m.area || (lng >= m.area[0] && lat >= m.area[1] && lng <= m.area[2] && lat <= m.area[3]));

/** Giorni mostrati al più (ECMWF arriva a 15). */
export const MAX_DAYS = 7;

/** Indirizzo di una variabile a un istante (indice in `valid_times`). */
export const fieldUrl = (model: string, step: number, variable: string): string => `${DATA_URL}/${model}/latest.json?time_step=valid_times_${step}&variable=${variable}`;

export interface Step {
  /** Indice in `valid_times`. */
  index: number;
  time: Date;
}

export interface DaySteps {
  /** `AAAA-MM-GG` nell'ora del dispositivo. */
  date: string;
  steps: Step[];
}

/** Istanti raggruppati per giorno; si scartano quelli passati da più di un'ora. */
export function daysOf(validTimes: string[], now: number): DaySteps[] {
  const out: DaySteps[] = [];
  validTimes.forEach((t, index) => {
    const time = new Date(t);
    if (time.getTime() < now - 3_600_000) return;
    const date = `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}-${String(time.getDate()).padStart(2, '0')}`;
    if (out.at(-1)?.date !== date) out.push({ date, steps: [] });
    out.at(-1)!.steps.push({ index, time });
  });
  return out.slice(0, MAX_DAYS);
}

/** Velocità (km/h) a cui la freccia è più lunga (un passo di griglia e mezzo: con frecce fitte resta leggibile la differenza). */
export const FULL_ARROW_KMH = 100;
export const FULL_ARROW_STEPS = 1.5;

/**
 * Freccia del vento come linee: lunghezza proporzionale alla velocità (0–100 km/h su un passo di griglia), punta verso
 * dove va il vento (`from` è la direzione di provenienza, gradi da nord).
 */
export function arrowLines(lng: number, lat: number, kmh: number, from: number, spacingM: number): [number, number][][] {
  const length = (Math.min(kmh, FULL_ARROW_KMH) / FULL_ARROW_KMH) * spacingM * FULL_ARROW_STEPS;
  const to = ((from + 180) * Math.PI) / 180;
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const at = (dist: number, angle: number, x: number, y: number): [number, number] => [x + Math.sin(angle) * dist * mLng, y + Math.cos(angle) * dist * mLat];
  const tail = at(-length / 2, to, lng, lat);
  const tip = at(length / 2, to, lng, lat);
  const head = Math.min(length * 0.45, spacingM * 0.3);
  return [
    [tail, tip],
    [at(head, to + (150 * Math.PI) / 180, tip[0], tip[1]), tip, at(head, to - (150 * Math.PI) / 180, tip[0], tip[1])],
  ];
}
