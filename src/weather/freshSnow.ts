/**
 * Vista inverno: la neve che cadrà nelle prossime 24 ore, decisa sul terreno vero. Per ogni ora la precipitazione del
 * modello (ICON 2I, riquadri del Worker) conta come neve sopra la quota neve di quell'ora, in parte entro 100 m, e non
 * conta sotto; la somma è disegnata a linee con i centimetri (1 mm d'acqua ≈ 1 cm). Stima: le quantità hanno il
 * dettaglio di circa 2 km, senza accumuli del vento.
 */
import { addProtocol } from 'maplibre-gl';
import type * as maplibregl from 'maplibre-gl';
import { HD_DEM } from '../config/sources';
import { HD_TILE_SIZE, type HdDem } from '../dem/hdDem';
import { LruCache } from '../lib/async';
import { tileBounds3857 } from '../lib/mercator';
import { h } from '../ui/dom';
import { cellsFor, decodeField, FIELD_MODEL, fieldPath, GRID, joinGroups, mergePatches, requestsFor, type Patch } from './field';
import { DATA_URL, padded, runFile, type Latest } from './maps';
import { OPEN_METEO_ATTRIBUTION } from './openMeteo';
import { band, FRESH_HOURS } from './snow';

const PROTOCOL = 'ae3dfresh';
export const FRESH_LAYER_ID = 'winter-fresh';
/** Soglie delle linee, in cm. */
export const LINE_CM = [1, 5, 10, 20, 30, 50, 80];
const VARIABLES = ['precipitation', 'snowfall_water_equivalent', 'snowfall_height'];
const STEP = 16;
const R = 6378137;
const KEY = 'ae3d-winter-fresh';
const PARALLEL = 6;

/**
 * Parte di neve a una quota, data la quota neve: nulla 100 m sotto, tutta 100 m sopra, in mezzo sfumata (senza i
 * gradini, che disegnerebbero linee lungo le quote).
 */
export const snowRamp = (elevation: number, snowline: number): number => Math.min(1, Math.max(0, (elevation - snowline + 100) / 200));

/** Un'ora di modello in un punto: pioggia e neve (mm), quota neve (m, NaN se il modello non la dice). */
export interface Hour {
  rain: number;
  snow: number;
  snowline: number;
}

/** Neve (cm) caduta a una quota nelle ore date; NaN senza nessun dato. */
export function totalCm(elevation: number, hours: readonly Hour[]): number {
  let sum = 0;
  let known = false;
  for (const { rain, snow, snowline } of hours) {
    const cm = Number.isFinite(snowline) && Number.isFinite(rain) ? rain * snowRamp(elevation, snowline) : snow;
    if (!Number.isFinite(cm)) continue;
    sum += cm;
    known = true;
  }
  return known && Number.isFinite(elevation) ? sum : NaN;
}

type Sample = (lat: number, lng: number) => Hour[];

export class FreshSnow {
  readonly legend: HTMLElement;
  private readonly box: HTMLInputElement;
  private readonly status = h('span', { class: 'snow-detail' });
  private sample: Sample | null = null;
  private area?: [number, number, number, number];
  private active = false;
  private version = 0;
  private run?: AbortController;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
    dem: HdDem,
    private readonly elevationAt: (lng: number, lat: number) => Promise<number | null>,
    private readonly beforeLayer: () => string | undefined,
  ) {
    this.box = h('input', { type: 'checkbox', checked: localStorage.getItem(KEY) !== '0' });
    this.box.addEventListener('change', () => {
      localStorage.setItem(KEY, this.box.checked ? '1' : '0');
      this.apply();
    });
    this.legend = h('section', { class: 'snow-legend', 'aria-label': 'Neve nuova prevista', hidden: true }, [
      h('label', { class: 'fresh-toggle' }, [this.box, h('strong', {}, [`Neve nuova ${FRESH_HOURS} h`])]),
      h('span', { class: 'snow-detail' }, ['Linee in cm, stima (ICON 2I).']),
      this.status,
    ]);
    registerProtocol(dem, () => this.sample);
    map.on('moveend', () => void this.refresh());
    map.on('style.load', () => this.draw());
  }

  setOn(on: boolean): void {
    this.active = on;
    this.legend.hidden = !on;
    this.apply();
  }

  private apply(): void {
    if (this.active && this.box.checked) return void this.refresh();
    this.run?.abort();
    this.area = undefined;
    this.sample = null;
    this.status.textContent = '';
    this.remove();
  }

  private async refresh(): Promise<void> {
    if (!this.active || !this.box.checked) return;
    const b = this.map.getBounds();
    const view = padded([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], 0);
    if (this.area && view[0] >= this.area[0] && view[1] >= this.area[1] && view[2] <= this.area[2] && view[3] <= this.area[3]) return void this.writeCentre();
    const area = padded(view);
    const cells = cellsFor(area);
    this.run?.abort();
    if (!this.workerUrl || !cells.length) {
      this.area = undefined;
      this.sample = null;
      this.remove();
      this.status.textContent = this.workerUrl ? 'Avvicina la mappa alle Alpi.' : 'Non disponibile in questa installazione.';
      return;
    }
    const run = (this.run = new AbortController());
    this.area = area;
    this.status.textContent = 'Sommo le ore…';
    try {
      const hours = await this.load(cells, run.signal);
      if (run.signal.aborted) return;
      this.sample = (lat, lng) => hours.map((hour) => hour(lat, lng));
      this.version++;
      this.draw();
      await this.writeCentre();
    } catch (e) {
      if (run.signal.aborted) return;
      console.warn('[neve nuova]', e);
      this.area = undefined;
      this.status.textContent = 'Non disponibile ora.';
    }
  }

  /** Le griglie delle prossime ore, una funzione per ora. */
  private async load(cells: string[], signal: AbortSignal): Promise<((lat: number, lng: number) => Hour)[]> {
    const latest = (await (await fetch(`${DATA_URL}/${FIELD_MODEL}/latest.json`, { signal })).json()) as Latest;
    const now = Date.now();
    const times = latest.valid_times.map((t) => new Date(t)).filter((t) => t.getTime() > now).slice(0, FRESH_HOURS);
    const get = async (path: string): Promise<Patch> => {
      const res = await fetch(`${this.workerUrl}${path}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return decodeField(await res.arrayBuffer());
    };
    const out: ((lat: number, lng: number) => Hour)[] = new Array(times.length);
    let next = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      for (let k = next++; k < times.length; k = next++) {
        const file = runFile(FIELD_MODEL, new Date(latest.reference_time), times[k]);
        const patch = mergePatches(await Promise.all(cells.map((cell) => Promise.all(requestsFor(cell, VARIABLES).map((g) => get(fieldPath(file, cell, g)!))).then(joinGroups))));
        out[k] = hourOf(patch);
        this.status.textContent = `Sommo le ore: ${++done} di ${times.length}…`;
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return out;
  }

  private async writeCentre(): Promise<void> {
    const sample = this.sample;
    if (!sample) return;
    const c = this.map.getCenter();
    const elevation = await this.elevationAt(c.lng, c.lat);
    const cm = elevation === null ? NaN : totalCm(elevation, sample(c.lat, c.lng));
    if (sample !== this.sample) return;
    this.status.textContent = Number.isNaN(cm) ? '' : `Al centro, ${Math.round(elevation!)} m: ${cm < 0.5 ? 'niente' : `circa ${Math.max(1, Math.round(cm))} cm`}.`;
  }

  private draw(): void {
    if (!this.sample) return;
    const tiles = [`${PROTOCOL}://{z}/{x}/{y}?k=${this.version}`];
    try {
      const source = this.map.getSource(FRESH_LAYER_ID) as maplibregl.RasterTileSource | undefined;
      if (source) source.setTiles(tiles);
      else this.map.addSource(FRESH_LAYER_ID, { type: 'raster', tiles, tileSize: 512, maxzoom: HD_DEM.maxzoom, attribution: OPEN_METEO_ATTRIBUTION });
      if (!this.map.getLayer(FRESH_LAYER_ID)) this.map.addLayer({ id: FRESH_LAYER_ID, type: 'raster', source: FRESH_LAYER_ID, paint: { 'raster-fade-duration': 0 } }, this.beforeLayer());
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  private remove(): void {
    if (this.map.getLayer(FRESH_LAYER_ID)) this.map.removeLayer(FRESH_LAYER_ID);
    if (this.map.getSource(FRESH_LAYER_ID)) this.map.removeSource(FRESH_LAYER_ID);
  }
}

/** Pioggia, neve e quota neve sfumate tra le celle del modello; NaN fuori. */
function hourOf(p: Patch): (lat: number, lng: number) => Hour {
  const at = (name: string, lat: number, lng: number): number => {
    const data = p.values.get(name);
    const x = (lng - GRID.lonMin - p.x0 * GRID.dx) / (GRID.dx * p.step);
    const y = (lat - GRID.latMin - p.y0 * GRID.dy) / (GRID.dy * p.step);
    const i = Math.floor(x);
    const j = Math.floor(y);
    if (!data || i < 0 || j < 0 || i + 1 >= p.nx || j + 1 >= p.ny) return NaN;
    const k = j * p.nx + i;
    const fx = x - i;
    return (data[k] * (1 - fx) + data[k + 1] * fx) * (1 - (y - j)) + (data[k + p.nx] * (1 - fx) + data[k + p.nx + 1] * fx) * (y - j);
  };
  return (lat, lng) => ({ rain: at('precipitation', lat, lng), snow: at('snowfall_water_equivalent', lat, lng), snowline: at('snowfall_height', lat, lng) });
}

/** I cm di una tessera n×n: il modello su un reticolo rado (è liscio), la quota di ogni pixel. */
export function tileCm(sample: Sample, heights: Float32Array, b: { minX: number; minY: number; maxX: number; maxY: number }, n: number): Float32Array {
  const m = Math.ceil(n / STEP) + 1;
  const nodes: Hour[][] = [];
  for (let j = 0; j < m; j++) {
    const lat = (2 * Math.atan(Math.exp((b.maxY - ((j * STEP + 0.5) / n) * (b.maxY - b.minY)) / R)) - Math.PI / 2) * (180 / Math.PI);
    for (let i = 0; i < m; i++) nodes.push(sample(lat, ((b.minX + ((i * STEP + 0.5) / n) * (b.maxX - b.minX)) / R) * (180 / Math.PI)));
  }
  const count = nodes[0].length;
  const hours: Hour[] = Array.from({ length: count }, () => ({ rain: 0, snow: 0, snowline: 0 }));
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const gj = Math.floor(j / STEP);
    const fy = j / STEP - gj;
    for (let i = 0; i < n; i++) {
      const gi = Math.floor(i / STEP);
      const fx = i / STEP - gi;
      const a = nodes[gj * m + gi];
      const c = nodes[gj * m + gi + 1];
      const d = nodes[(gj + 1) * m + gi];
      const e = nodes[(gj + 1) * m + gi + 1];
      for (let k = 0; k < count; k++) {
        const to = hours[k];
        to.rain = (a[k].rain * (1 - fx) + c[k].rain * fx) * (1 - fy) + (d[k].rain * (1 - fx) + e[k].rain * fx) * fy;
        to.snow = (a[k].snow * (1 - fx) + c[k].snow * fx) * (1 - fy) + (d[k].snow * (1 - fx) + e[k].snow * fx) * fy;
        to.snowline = (a[k].snowline * (1 - fx) + c[k].snowline * fx) * (1 - fy) + (d[k].snowline * (1 - fx) + e[k].snowline * fx) * fy;
      }
      out[j * n + i] = totalCm(heights[j * n + i], hours);
    }
  }
  return out;
}

const LINE = 'rgb(92, 22, 140)';

function registerProtocol(dem: HdDem, current: () => Sample | null): void {
  const cache = new LruCache<string, Promise<Float32Array>>(48);
  addProtocol(PROTOCOL, async (params) => {
    const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)/.exec(params.url)!.map(Number);
    const n = HD_TILE_SIZE;
    const key = `${z}/${x}/${y}`;
    let heights = cache.get(key);
    if (!heights) {
      heights = dem.pixelHeights(z, x, y);
      heights.catch(() => cache.delete(key));
      cache.set(key, heights);
    }
    const ground = await heights;
    const canvas = new OffscreenCanvas(n * 2, n * 2);
    const ctx = canvas.getContext('2d')!;
    const sample = current();
    if (sample) drawLines(ctx, tileCm(sample, ground, tileBounds3857(z, x, y), n), n);
    return { data: canvas.transferToImageBitmap() };
  });
}

/** Linee dove si passa una soglia, con il numero su ciascuna; la tela è il doppio dei valori. */
function drawLines(ctx: OffscreenCanvasRenderingContext2D, cm: Float32Array, n: number): void {
  const level = (i: number): number => (Number.isNaN(cm[i]) ? -1 : band(cm[i], LINE_CM));
  const points: [number, number, number][] = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      const here = level(k);
      const right = level(k + 1);
      const below = level(k + n);
      if (here !== right || here !== below) points.push([i * 2, j * 2, Math.max(here, right, below)]);
    }
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  for (const [x, y] of points) ctx.fillRect(x - 1, y - 1, 5, 5);
  ctx.fillStyle = LINE;
  for (const [x, y] of points) ctx.fillRect(x, y, 3, 3);
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'white';
  // Un numero per soglia: sul suo punto più vicino a metà tessera.
  for (let t = 0; t < LINE_CM.length; t++) {
    let best: [number, number] | null = null;
    for (const [x, y, k] of points) if (k === t && (!best || Math.hypot(x - n, y - n) < Math.hypot(best[0] - n, best[1] - n))) best = [x, y];
    if (!best || best[0] < 30 || best[0] > n * 2 - 30 || best[1] < 14 || best[1] > n * 2 - 14) continue;
    ctx.strokeText(`${LINE_CM[t]} cm`, best[0], best[1]);
    ctx.fillText(`${LINE_CM[t]} cm`, best[0], best[1]);
  }
}
