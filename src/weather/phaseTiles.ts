/**
 * Tempo significativo con pioggia o neve decise sul terreno vero, per i modelli che danno la quota neve: quantità,
 * nuvole e codice del tempo restano quelli delle celle del modello (sfumati tra l'una e l'altra); cosa cade dipende
 * dalla quota di ogni pixel (DTM) rispetto alla quota neve. Elaborazione nostra: la legenda lo dice.
 */
import { addProtocol } from 'maplibre-gl';
import { HD_TILE_SIZE, type HdDem } from '../dem/hdDem';
import { LruCache } from '../lib/async';
import { tileBounds3857 } from '../lib/mercator';
import { createPhaseGpu, type Dot, type PhaseGpu, type PhaseRaster } from './phaseGpu';
import { LOW_CLOUD, weatherClass, WEATHER_RGBA, WET_MM } from './significant';

export const PHASE_PROTOCOL = 'ae3dphase';
/** Entro questa distanza dalla quota neve: mista. */
export const MIX_M = 50;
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
  /** Le stesse griglie per la scheda grafica, se sono regolari. */
  raster?: PhaseRaster;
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

/** Le ultime tessere le ha disegnate la scheda grafica: solo allora i passaggi tra le ore sono abbastanza rapidi. */
let drawnByGpu = false;
export const gpuDraws = (): boolean => drawnByGpu;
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
  let gpu: PhaseGpu | null | undefined;
  const dot = ({ fill, rim, step, radius }: (typeof DOTS)[DotKind]): Dot => ({ fill: rgba(fill), rim: rgba(rim), step, radius });
  addProtocol(PHASE_PROTOCOL, async (params) => {
    const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)/.exec(params.url)!.map(Number);
    const zoom = Number(/[?&]zoom=([\d.]+)/.exec(params.url)?.[1] ?? z);
    const n = HD_TILE_SIZE;
    const heights = await heightsOf(z, x, y);
    // Quanto la tessera è ingrandita a schermo (da 1 a 2): le più lontane nelle viste inclinate restano in scala col terreno.
    const scale = 2 ** Math.min(1, Math.max(0, zoom - z));
    if (field?.raster) {
      gpu ??= createPhaseGpu({ size: n, out: OUT, step: STEP, mixM: MIX_M, dots: [dot(DOTS.low), dot(DOTS.fog), dot(DOTS.freezing)] });
      const image = gpu?.draw(field.raster, { key: `${z}/${x}/${y}`, heights, bounds: tileBounds3857(z, x, y), originX: x * OUT, originY: y * OUT, scale });
      drawnByGpu = Boolean(image);
      if (image) return { data: image };
    }
    const canvas = new OffscreenCanvas(OUT, OUT);
    const ctx = canvas.getContext('2d')!;
    const f = field;
    if (f) {
      const colors = new OffscreenCanvas(n, n);
      const small = colors.getContext('2d')!;
      const img = small.createImageData(n, n);
      paint(f, heights, tileBounds3857(z, x, y), n, img.data);
      small.putImageData(img, 0, 0);
      ctx.drawImage(colors, 0, 0, OUT, OUT);
      paintDots(ctx, f, z, x, y, scale);
    }
    // L'immagine così com'è: comprimerla in PNG, per poi decomprimerla subito, era la parte più lenta del cambio d'ora.
    return { data: canvas.transferToImageBitmap() };
  });
}

/** `#rrggbb` o `rgba(r, g, b, a)` come quattro numeri da 0 a 1. */
export function rgba(color: string): [number, number, number, number] {
  if (color.startsWith('#')) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).concat(1) as [number, number, number, number];
  const [r, g, b, a = 1] = color.match(/[\d.]+/g)!.map(Number);
  return [r / 255, g / 255, b / 255, a];
}

export type DotKind = 'low' | 'fog' | 'freezing';

/**
 * Puntini sopra il colore di fondo: scuri per le nubi basse, gialli per la nebbia, bianchi per quella gelata (colori
 * che non si confondono tra loro). Misure in pixel dello schermo, uguali a ogni zoom: `step` è il lato del reticolo
 * (con un punto in più al centro), `radius` il raggio. Puntini e non righe (sul 3D sembravano curve di livello) né
 * asterischi (sembrano neve).
 */
export const DOTS: Record<DotKind, { fill: string; rim: string; step: number; radius: number }> = {
  low: { fill: '#2b3346', rim: 'rgba(255, 255, 255, 0.8)', step: 11, radius: 1.2 },
  fog: { fill: '#ffd400', rim: '#6b5200', step: 8, radius: 1.2 },
  freezing: { fill: '#ffffff', rim: '#2b3346', step: 8, radius: 1.2 },
};

export function dotKind(code: number, low: number): DotKind | null {
  if (code === 45) return 'fog';
  if (code === 48) return 'freezing';
  return low >= LOW_CLOUD ? 'low' : null;
}

/**
 * Punti del reticolo di passo `period` che toccano una tessera di lato `size` la cui origine (in pixel dall'origine del
 * mondo) è `originX, originY`: in coordinate della tessera, gli stessi delle vicine sui bordi.
 */
export function lattice(originX: number, originY: number, size: number, period: number): [number, number][] {
  const out: [number, number][] = [];
  for (const offset of [period / 4, (period * 3) / 4]) {
    const first = (origin: number): number => ((((offset - origin) % period) + period) % period) - period;
    for (let y = first(originY); y < size + period; y += period) for (let x = first(originX); x < size + period; x += period) out.push([x, y]);
  }
  return out;
}

/** Lato della tela della tessera: il doppio delle quote, così i puntini restano nitidi. */
const OUT = 512;

/** Disegna i puntini di nebbia e nubi basse; `scale`: pixel dello schermo per pixel della tela. */
function paintDots(ctx: OffscreenCanvasRenderingContext2D, f: PhaseField, z: number, x: number, y: number, scale: number): void {
  const b = tileBounds3857(z, x, y);
  const lngOf = (px: number): number => ((b.minX + (px / OUT) * (b.maxX - b.minX)) / R) * (180 / Math.PI);
  const latOf = (py: number): number => (2 * Math.atan(Math.exp((b.maxY - (py / OUT) * (b.maxY - b.minY)) / R)) - Math.PI / 2) * (180 / Math.PI);
  for (const kind of ['low', 'fog', 'freezing'] as const) {
    const { fill, rim, step, radius } = DOTS[kind];
    ctx.beginPath();
    for (const [px, py] of lattice(x * OUT, y * OUT, OUT, step / scale)) {
      const lat = latOf(py);
      const lng = lngOf(px);
      if (dotKind(f.code(lat, lng), f.low(lat, lng)) !== kind) continue;
      ctx.moveTo(px + radius / scale, py);
      ctx.arc(px, py, radius / scale, 0, 2 * Math.PI);
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = rim;
    // Si vede la metà esterna del bordo (l’altra la copre il riempimento): circa un pixel.
    ctx.lineWidth = 1.3 / scale;
    ctx.stroke();
    ctx.fill();
  }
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
      // Sotto, fenomeni e nuvolosità; nebbia e nubi basse sono puntini sopra (paintDots), così si vedono entrambi.
      const c = weatherClass({ rain, cloud: f.cloud(lat, lng), snow: Number.isNaN(share) ? f.snow(lat, lng) : rain * share, code: code === 45 || code === 48 ? 0 : code, cape: f.cape(lat, lng) });
      if (Number.isNaN(c)) continue;
      const [r, g, blue, alpha] = WEATHER_RGBA[c];
      out.set([r, g, blue, Math.round(alpha * 255)], (j * n + i) * 4);
    }
  }
}
