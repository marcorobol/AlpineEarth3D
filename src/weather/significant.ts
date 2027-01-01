/**
 * «Tempo significativo»: un solo campo a categorie, calcolato per ogni cella dai campi del modello, come nelle carte che
 * uniscono nuvolosità e fenomeni. Soglie e colori sono scelte nostre.
 */

/** Nome della variabile ricavata (regola di derivazione della libreria, meteoLayers.ts). */
export const WEATHER_VARIABLE = 'ae3d_weather';

/** mm/h: sotto è asciutto, da `MODERATE` è moderata, da `HEAVY` forte. */
export const WET_MM = 0.1;
export const MODERATE_MM = 1;
export const HEAVY_MM = 4;

/** Categorie oltre le dieci fasce di nuvolosità (0–9). L'ordine è quello della scala dei colori. */
export const CLASS = { fog: 10, freezingFog: 11, rain: 12, mixed: 15, snow: 17, ice: 20, storm: 22, lowCloud: 24 } as const;
/** Nuvole basse (%) da cui una cella asciutta le mostra come tali. */
export const LOW_CLOUD = 75;
/** Temporale stimato (dove il modello non dà il codice del tempo): CAPE (J/kg) da qui, con pioggia almeno moderata. */
export const STORM_CAPE = 500;

const strength = (mm: number): number => (mm >= HEAVY_MM ? 2 : mm >= MODERATE_MM ? 1 : 0);

export interface WeatherInput {
  /** Precipitazione, mm/h. */
  rain: number;
  /** Copertura, %. */
  cloud: number;
  /** mm/h d'acqua equivalente; NaN se il modello non la distingue. */
  snow: number;
  /** Codice WMO; NaN se il modello non lo dà. */
  code: number;
  /** Nuvole basse, % (NaN o assente se il modello non le dà). */
  low?: number;
  /** J/kg (NaN o assente se il modello non lo dà). */
  cape?: number;
}

/** Categoria di una cella, o NaN senza dati. */
export function weatherClass({ rain, cloud, snow, code, low = NaN, cape = NaN }: WeatherInput): number {
  if (code >= 95) return CLASS.storm + (code >= 96 ? 1 : 0);
  // Con il codice del tempo decide il modello; senza, si stima dall'energia disponibile e dalla pioggia.
  if (Number.isNaN(code) && cape >= STORM_CAPE && rain >= MODERATE_MM) return CLASS.storm;
  if (code === 56 || code === 66) return CLASS.ice;
  if (code === 57 || code === 67) return CLASS.ice + 1;
  if (rain >= WET_MM) {
    const share = Number.isNaN(snow) ? (code >= 71 && code <= 86 && code !== 80 && code !== 81 && code !== 82 ? 1 : 0) : snow / rain;
    if (share >= 0.8) return CLASS.snow + strength(rain);
    if (share >= 0.2) return CLASS.mixed + (rain >= MODERATE_MM ? 1 : 0);
    return CLASS.rain + strength(rain);
  }
  if (code === 45) return CLASS.fog;
  if (code === 48) return CLASS.freezingFog;
  if (low >= LOW_CLOUD) return CLASS.lowCloud;
  return Number.isNaN(cloud) ? NaN : Math.min(9, Math.max(0, Math.floor(cloud / 10)));
}

/** Temperatura di bulbo umido (°C) da temperatura e umidità relativa (Stull 2011, a pressione del livello del mare). */
export function wetBulb(t: number, rh: number): number {
  return t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) + 0.00391838 * rh ** 1.5 * Math.atan(0.023101 * rh) - 4.686035;
}

/**
 * Parte nevosa stimata, per i modelli che non la distinguono: tutta neve fino a 0,5 °C di bulbo umido, tutta pioggia da
 * 1,5 °C, in mezzo mista. NaN senza dati.
 */
export function snowShare(t: number, rh: number): number {
  return Math.min(1, Math.max(0, 1.5 - wetBulb(t, rh)));
}

type Rgb = [number, number, number];
type Rgba = [number, number, number, number];
/** Copertura nuvolosa (%): velo grigio freddo sul terreno color panna, più coprente dove il cielo è più chiuso; sereno trasparente. */
export const CLOUD_BREAKS = [10, 30, 50, 70, 90];
export const CLOUD_COLORS: Rgba[] = [[104, 122, 148, 0.16], [100, 118, 146, 0.27], [94, 112, 142, 0.38], [86, 104, 136, 0.48], [76, 94, 128, 0.58]];
/** Le dieci fasce di copertura con gli stessi veli di «Pioggia e nuvole»: la prima (sotto il 10%) non si vede. */
const CLOUDS: Rgba[] = Array.from({ length: 10 }, (_, i): Rgba => (i === 0 ? [104, 122, 148, 0] : CLOUD_COLORS[Math.floor((i - 1) / 2)]));
/** Opacità dei fenomeni. */
const PHENOMENA_ALPHA = 0.86;

/** Gruppi della legenda: i colori in ordine di categoria, dal più debole. */
export const WEATHER_KEY: { label: string; colors: Rgb[] }[] = [
  { label: 'nuvole', colors: [[206, 212, 222], [160, 170, 186], [112, 126, 150]] },
  { label: 'nebbia, gelata', colors: [[255, 236, 66], [190, 176, 40]] },
  { label: 'pioggia', colors: [[96, 232, 96], [44, 184, 52], [10, 116, 24]] },
  { label: 'mista', colors: [[255, 196, 138], [255, 145, 46]] },
  { label: 'neve', colors: [[84, 226, 255], [70, 132, 255], [44, 88, 196]] },
  { label: 'gelicidio', colors: [[255, 80, 80], [188, 0, 0]] },
  { label: 'temporale, grandine', colors: [[255, 102, 240], [164, 20, 184]] },
  { label: 'nubi basse', colors: [[190, 170, 120]] },
];

/** Colori di tutte le categorie, indice = categoria. */
export const WEATHER_COLORS: Rgb[] = [...CLOUDS.map(([r, g, b]): Rgb => [r, g, b]), ...WEATHER_KEY.slice(1).flatMap((g) => g.colors)];
/** Come `WEATHER_COLORS`, con l'opacità: le nuvole sono veli, i fenomeni quasi pieni. */
export const WEATHER_RGBA: Rgba[] = WEATHER_COLORS.map(([r, g, b], i) => [r, g, b, i < CLOUDS.length ? CLOUDS[i][3] : PHENOMENA_ALPHA]);
