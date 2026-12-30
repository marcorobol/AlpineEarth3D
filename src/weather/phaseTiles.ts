/**
 * Tempo significativo con pioggia o neve decise sul terreno vero, per i modelli che danno la quota neve: quantità,
 * nuvole e codice del tempo restano quelli delle celle del modello (sfumati tra l'una e l'altra); cosa cade dipende
 * dalla quota di ogni pixel (DTM) rispetto alla quota neve. Elaborazione nostra: la legenda lo dice.
 */
import { addProtocol } from 'maplibre-gl';
import { HD_TILE_SIZE, type HdDem } from '../dem/hdDem';
import { LruCache } from '../lib/async';
import { tileBounds3857 } from '../lib/mercator';
import { CLASS, LOW_CLOUD, WEATHER_COLORS, weatherClass, WET_MM } from './significant';

export const PHASE_PROTOCOL = 'ae3dphase';
/** Entro questa distanza dalla quota neve: mista. */
export const MIX_M = 100;
/** La quota neve si legge ogni tanti pixel e si sfuma: è liscia, e così il calcolo è rapido. */
const STEP = 16;
const R = 6378137;

export type Field = (lat: number, lng: number) => number;

/** I campi del modello per un istante; NaN dove non c'è dato. */
export interface PhaseField {
  rain: Field;
  snow: Field;
  snowline: Field;
  cloud: Field;
  low: Field;
  code: Field;
  cape: Field;
}

/** Parte di neve al suolo a una quota, data la quota neve; NaN se non si può dire. */
export const shareAt = (elevation: number, snowline: number): number => {
  if (!Number.isFinite(snowline) || !Number.isFinite(elevation)) return NaN;
  return elevation > snowline + MIX_M ? 1 : elevation < snowline - MIX_M ? 0 : 0.5;
};

/**
 * Nei file la pioggia va a passi di 0,1 mm, come la soglia del «piove»: sfumata, il confine sta a metà tra asciutto e
 * 0,1, altrimenti cade sui punti della griglia e viene a scalini.
 */
export const wetRain = (mm: number): number => (mm >= WET_MM / 2 ? Math.max(mm, WET_MM) : mm);

/** Codici del tempo, che non si possono mediare: nebbia (45, 48) sfumata come presenza, il resto della cella. */
export function smoothCode(cell: Field, fog: Field, freezingFog: Field): Field {
  return (lat, lng) => {
    if (freezingFog(lat, lng) > 0.5) return 48;
    if (fog(lat, lng) > 0.5) return 45;
    const c = cell(lat, lng);
    return c === 45 || c === 48 ? 0 : c;
  };
}

let field: PhaseField | null = null;
export const setPhaseField = (f: PhaseField | null): void => void (field = f);

export function registerPhaseProtocol(dem: HdDem): void {
  /** Quote decodificate, riusate a ogni cambio d'ora. */
  const cache = new LruCache<string, Promise<Float32Array>>(64);
  const heightsOf = (z: number, x: number, y: number): Promise<Float32Array> => {
    const key = `${z}/${x}/${y}`;
    let p = cache.get(key);
    if (!p) {
      p = dem.pixelHeights(z, x, y);
      p.catch(() => cache.delete(key));
      cache.set(key, p);
    }
    return p;
  };
  addProtocol(PHASE_PROTOCOL, async (params) => {
    const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)/.exec(params.url)!.map(Number);
    const n = HD_TILE_SIZE;
    const heights = await heightsOf(z, x, y);
    const canvas = new OffscreenCanvas(n, n);
    const ctx = canvas.getContext('2d')!;
    const f = field;
    if (f) {
      const img = ctx.createImageData(n, n);
      paint(f, heights, tileBounds3857(z, x, y), n, img.data);
      ctx.putImageData(img, 0, 0);
    }
    return { data: await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer() };
  });
}

const LOW_DOT: readonly [number, number, number] = [62, 52, 40];

/**
 * Il colore del puntino in un pixel, o null. Reticoli sfalsati con passi che dividono il lato della tessera, così
 * continuano da una tessera all'altra: fitti e gialli per la nebbia (scuri se gelata), radi e bruni per le nubi basse.
 * Puntini e non righe (sul 3D sembravano curve di livello) né asterischi (sembrano neve).
 */
export function dotAt(i: number, j: number, code: number, low: number): readonly [number, number, number] | null {
  // Distanza al quadrato dal centro più vicino di un reticolo di passo `step` con un punto in più al centro.
  const near = (step: number): number => {
    const half = step / 2;
    const d = (o: number): number => {
      const dx = ((((i - o) % step) + step) % step) - half / 2;
      const dy = ((((j - o) % step) + step) % step) - half / 2;
      return dx * dx + dy * dy;
    };
    return Math.min(d(0), d(half));
  };
  if (code === 45) return near(8) <= 2 ? WEATHER_COLORS[CLASS.fog] : null;
  if (code === 48) return near(8) <= 2 ? WEATHER_COLORS[CLASS.freezingFog] : null;
  return low >= LOW_CLOUD && near(16) <= 4 ? LOW_DOT : null;
}

/** Colora i pixel di una tessera n×n. */
export function paint(f: PhaseField, heights: Float32Array, b: { minX: number; minY: number; maxX: number; maxY: number }, n: number, out: Uint8ClampedArray): void {
  const lngOf = (i: number): number => ((b.minX + ((i + 0.5) / n) * (b.maxX - b.minX)) / R) * (180 / Math.PI);
  const latOf = (j: number): number => (2 * Math.atan(Math.exp((b.maxY - ((j + 0.5) / n) * (b.maxY - b.minY)) / R)) - Math.PI / 2) * (180 / Math.PI);
  const m = Math.ceil(n / STEP) + 1;
  const lines = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) lines[j * m + i] = f.snowline(latOf(j * STEP), lngOf(i * STEP));
  for (let j = 0; j < n; j++) {
    const lat = latOf(j);
    const gj = Math.floor(j / STEP);
    const fy = j / STEP - gj;
    for (let i = 0; i < n; i++) {
      const gi = Math.floor(i / STEP);
      const fx = i / STEP - gi;
      const k = gj * m + gi;
      const line = (lines[k] * (1 - fx) + lines[k + 1] * fx) * (1 - fy) + (lines[k + m] * (1 - fx) + lines[k + m + 1] * fx) * fy;
      const lng = lngOf(i);
      const rain = wetRain(f.rain(lat, lng));
      const share = shareAt(heights[j * n + i], line);
      const code = f.code(lat, lng);
      const fog = code === 45 || code === 48;
      // Sotto, fenomeni e nuvolosità; nebbia e nubi basse sono puntini sopra, così si vedono entrambi.
      const c = weatherClass({ rain, cloud: f.cloud(lat, lng), snow: Number.isNaN(share) ? f.snow(lat, lng) : rain * share, code: fog ? 0 : code, cape: f.cape(lat, lng) });
      if (Number.isNaN(c)) continue;
      const dot = dotAt(i, j, code, f.low(lat, lng));
      const base = WEATHER_COLORS[c];
      // La nebbia è piena; le nubi basse scuriscono il colore di sotto, per non coprirlo.
      const [r, g, blue] = !dot ? base : fog ? dot : base.map((v, k) => Math.round(v * 0.35 + dot[k] * 0.65));
      out.set([r, g, blue, 219], (j * n + i) * 4);
    }
  }
}
