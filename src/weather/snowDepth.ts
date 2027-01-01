/**
 * Vista inverno: l'altezza della neve al suolo, stimata. Il satellite dice dove c'è neve; quanta è la media di due stime:
 * dalle stazioni vicine in funzione della quota (regressione pesata sulla distanza), e dal modello ICON 2I corretto con
 * quanto sbaglia alle stazioni vicine. Sui dati del 2027-01-01 (150 stazioni, ognuna stimata senza sé stessa) la media
 * sbaglia di 18 cm, le sole stazioni di 19, il solo modello di 34 (SOURCES.md).
 */
import { addProtocol } from 'maplibre-gl';
import type * as maplibregl from 'maplibre-gl';
import { HD_DEM } from '../config/sources';
import { HD_TILE_SIZE, type HdDem } from '../dem/hdDem';
import { LruCache } from '../lib/async';
import { tileBounds3857 } from '../lib/mercator';
import { SNOW_ATTRIBUTION, SNOW_VERSION } from '../snow/snowProducts';
import { FIELD_MODEL, GRID } from './field';
import { DATA_URL, runFile, type Latest } from './maps';
import { METEOTRENTINO, parseLinea, parseTrentinoLast, parseTrentinoList, type Station } from '../stations/data';
import { h } from '../ui/dom';
import { band } from './snow';

const PROTOCOL = 'ae3ddepth';
export const DEPTH_LAYER_ID = 'winter-depth';
export const DEPTH_STEPS_CM = [1, 20, 50, 100, 150];
/** Dall'azzurro al blu notte; sotto la prima soglia, dove il satellite vede neve, il primo colore. */
export const DEPTH_COLORS: [number, number, number, number][] = [[205, 236, 255, 150], [122, 190, 250, 165], [48, 122, 224, 170], [28, 64, 170, 190], [22, 20, 96, 205]];
/** Distanza (km) a cui il peso di una stazione si riduce a circa un terzo. */
const SIGMA_KM = 25;
/** Sotto i 1000 m non si chiedono le stazioni di Meteotrentino (una richiesta per stazione): poche misurano neve. */
const TRENTINO_MIN_M = 1000;
const KEY = 'ae3d-winter-depth';
const STEP = 16;
const R = 6378137;
/** Il satellite serve le tessere da questi livelli. */
const SAT_MIN_Z = 8;
const SAT_MAX_Z = 12;

/** Neve al suolo del modello in un punto (cm); NaN fuori dalla zona letta o senza modello. */
export type ModelDepth = (lat: number, lng: number) => number;

/** Distanza (km) per la correzione del modello: più larga, perché il suo errore cambia più lentamente della neve. */
const CORRECTION_KM = 40;

export interface Measure {
  lat: number;
  lng: number;
  /** m */
  altitude: number;
  /** cm */
  snow: number;
}

/** Neve in funzione della quota attorno a un punto: media a quota `z`, cm per metro. */
export interface Fit {
  z: number;
  cm: number;
  slope: number;
}

export function fitAt(lat: number, lng: number, measures: readonly Measure[]): Fit | null {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  let sw = 0;
  let sz = 0;
  let sh = 0;
  let szz = 0;
  let szh = 0;
  for (const m of measures) {
    const d2 = ((m.lng - lng) * kx) ** 2 + ((m.lat - lat) * 111) ** 2;
    const w = Math.exp(-d2 / SIGMA_KM ** 2);
    sw += w;
    sz += w * m.altitude;
    sh += w * m.snow;
    szz += w * m.altitude * m.altitude;
    szh += w * m.altitude * m.snow;
  }
  // Troppo lontano da ogni stazione: non si stima.
  if (sw < 0.5) return null;
  const z = sz / sw;
  const cm = sh / sw;
  const variance = szz / sw - z * z;
  // La neve cresce con la quota, al più di 50 cm ogni 100 m.
  const slope = variance > 100 ? Math.min(0.5, Math.max(0, (szh / sw - z * cm) / variance)) : 0;
  return { z, cm, slope };
}

/** Di quanto il modello sbaglia (cm) attorno a un punto, dalle stazioni vicine; verso zero dove sono lontane. */
export function correctionAt(lat: number, lng: number, measures: readonly Measure[], model: ModelDepth): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  let sw = 0;
  let sr = 0;
  for (const m of measures) {
    const at = model(m.lat, m.lng);
    if (Number.isNaN(at)) continue;
    const w = Math.exp(-(((m.lng - lng) * kx) ** 2 + ((m.lat - lat) * 111) ** 2) / CORRECTION_KM ** 2);
    sw += w;
    sr += w * (m.snow - at);
  }
  return sr / (sw + 0.3);
}

/** Media delle due stime; se ne manca una, l'altra. */
export function blend(stations: number, model: number): number {
  if (Number.isNaN(model)) return stations;
  const corrected = Math.max(0, model);
  return Number.isNaN(stations) ? corrected : (stations + corrected) / 2;
}

export const depthAt = (fit: Fit | null, altitude: number): number => (fit && Number.isFinite(altitude) ? Math.max(0, fit.cm + fit.slope * (altitude - fit.z)) : NaN);

/** Un pixel delle tessere neve del satellite (worker/snow.ts): neve azzurra, con l'opacità secondo la frazione. */
export const isSnowPixel = (r: number, b: number, a: number): boolean => b > 220 && r < 225 && a > 40;

/** Stazioni con un'altezza della neve recente: valanghe.report (tramite il Worker) e Meteotrentino (dal browser). */
async function loadMeasures(workerUrl: string): Promise<Measure[]> {
  const text = async (url: string): Promise<string> => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  const measure = (s: Station, snow: number | undefined): Measure[] => (snow !== undefined && s.altitude ? [{ lat: s.lat, lng: s.lng, altitude: s.altitude, snow }] : []);
  const others = text(`${workerUrl}/stations`).then((t) => parseLinea(JSON.parse(t)).flatMap((s) => measure(s, s.reading?.snow)));
  const trentino = text(`${METEOTRENTINO}/getListOfMeteoStations`).then(async (xml) => {
    const queue = parseTrentinoList(xml).filter((s) => (s.altitude ?? 0) >= TRENTINO_MIN_M);
    const out: Measure[] = [];
    const worker = async (): Promise<void> => {
      for (let s = queue.pop(); s; s = queue.pop()) {
        const reading = await text(`${METEOTRENTINO}/getLastDataOfMeteoStation?codice=${encodeURIComponent(s.code!)}`).then(parseTrentinoLast, () => undefined);
        if (reading && Date.now() - Date.parse(reading.time) < 86_400_000) out.push(...measure(s, reading.snow));
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    return out;
  });
  const parts = await Promise.allSettled([others, trentino]);
  const all = parts.flatMap((p) => (p.status === 'fulfilled' ? p.value : []));
  if (!all.length) throw new Error('nessuna stazione disponibile');
  return all;
}

/** Punto per punto del modello sulle Alpi [O, S, E, N]. */
const MODEL_BOX = [4.5, 43.5, 17, 48.5] as const;

/** La neve al suolo di ICON 2I all'ora più vicina, dal file di Open-Meteo. */
async function loadModel(): Promise<ModelDepth> {
  const latest = (await (await fetch(`${DATA_URL}/${FIELD_MODEL}/latest.json`, { signal: AbortSignal.timeout(20_000) })).json()) as Latest;
  const now = Date.now();
  const time = latest.valid_times.map((t) => new Date(t)).reduce((a, b) => (Math.abs(b.getTime() - now) < Math.abs(a.getTime() - now) ? b : a));
  const { OmFileReader, OmHttpBackend, OmDataType, BlockCacheBackend, LruBlockCache } = await import('@openmeteo/file-reader');
  const backend = new BlockCacheBackend(new OmHttpBackend({ url: runFile(FIELD_MODEL, new Date(latest.reference_time), time) }), new LruBlockCache(128 * 1024, 64), 0n, (base: bigint, block: number) => base + BigInt(block));
  const variable = await (await OmFileReader.create(backend)).getChildByName('snow_depth');
  if (!variable) throw new Error('manca snow_depth');
  const [w, s, e, n] = MODEL_BOX;
  const x0 = Math.floor((w - GRID.lonMin) / GRID.dx);
  const x1 = Math.ceil((e - GRID.lonMin) / GRID.dx) + 1;
  const y0 = Math.floor((s - GRID.latMin) / GRID.dy);
  const y1 = Math.min(GRID.ny, Math.ceil((n - GRID.latMin) / GRID.dy) + 1);
  const data = (await variable.read({ type: OmDataType.FloatArray, ranges: [{ start: y0, end: y1 }, { start: x0, end: x1 }] })) as Float32Array;
  const nx = x1 - x0;
  return (lat, lng) => {
    const fx = (lng - GRID.lonMin) / GRID.dx - x0;
    const fy = (lat - GRID.latMin) / GRID.dy - y0;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    if (i < 0 || j < 0 || i + 1 >= nx || j + 1 >= y1 - y0) return NaN;
    const k = j * nx + i;
    const u = fx - i;
    // Nel file in metri.
    return 100 * ((data[k] * (1 - u) + data[k + 1] * u) * (1 - (fy - j)) + (data[k + nx] * (1 - u) + data[k + nx + 1] * u) * (fy - j));
  };
}

interface Data {
  model: ModelDepth;
  measures: Measure[];
  date: string;
  workerUrl: string;
}

export class SnowDepth {
  readonly legend: HTMLElement;
  readonly box: HTMLInputElement;
  private data: Data | null = null;
  private active = false;
  private loading = false;
  private version = 0;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
    dem: HdDem,
    private readonly elevationAt: (lng: number, lat: number) => Promise<number | null>,
    private readonly beforeLayer: () => string | undefined,
    /** Il valore al centro, o come va il caricamento. */
    private readonly status: HTMLElement,
    private readonly onToggle: (on: boolean) => void,
  ) {
    this.box = h('input', { type: 'checkbox', checked: localStorage.getItem(KEY) !== '0' });
    this.box.addEventListener('change', () => this.setChecked(this.box.checked));
    const swatches = DEPTH_STEPS_CM.map((cm, i) => h('span', {}, [h('i', { style: `background:rgb(${DEPTH_COLORS[i].slice(0, 3).join(',')})` }), i === DEPTH_STEPS_CM.length - 1 ? `${cm}+` : String(cm)]));
    this.legend = h('div', { class: 'winter-section winter-row', 'aria-label': 'Neve al suolo stimata', role: 'group' }, [
      h('label', { class: 'winter-toggle' }, [this.box, h('strong', {}, ['Al suolo'])]),
      h('div', { class: 'meteo-sig-key winter-key' }, [...swatches, h('span', {}, ['cm'])]),
    ]);
    registerProtocol(dem, () => this.data);
    map.on('moveend', () => void this.writeCentre());
    map.on('style.load', () => this.draw());
  }

  get checked(): boolean {
    return this.box.checked;
  }

  setChecked(on: boolean): void {
    this.box.checked = on;
    localStorage.setItem(KEY, on ? '1' : '0');
    this.onToggle(on);
    this.apply();
  }

  setOn(on: boolean): void {
    this.active = on;
    this.apply();
  }

  private apply(): void {
    if (this.active && this.box.checked) return void this.load();
    this.remove();
  }

  private async load(): Promise<void> {
    if (this.data) {
      this.draw();
      return void this.writeCentre();
    }
    if (this.loading) return;
    if (!this.workerUrl) return void (this.status.textContent = 'Non disponibile in questa installazione.');
    this.loading = true;
    this.status.textContent = 'Leggo le stazioni…';
    try {
      const c = this.map.getCenter();
      const [measures, model, latest] = await Promise.all([
        loadMeasures(this.workerUrl),
        // Senza il modello restano le stazioni.
        loadModel().catch((e: unknown): ModelDepth => (console.warn('[neve al suolo] modello', e), () => NaN)),
        fetch(`${this.workerUrl}/snow/latest?c=snow&lon=${c.lng.toFixed(1)}&lat=${c.lat.toFixed(1)}`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.json() as Promise<{ date: string | null }>),
      ]);
      if (!latest.date) throw new Error('nessun passaggio del satellite');
      this.data = { measures, model, date: latest.date, workerUrl: new URL(this.workerUrl, location.href).href.replace(/\/$/, '') };
      this.version++;
      this.draw();
      await this.writeCentre();
    } catch (e) {
      console.warn('[neve al suolo]', e);
      this.status.textContent = 'Stima non disponibile ora.';
    } finally {
      this.loading = false;
    }
  }

  private async writeCentre(): Promise<void> {
    if (!this.active || !this.box.checked || !this.data) return;
    const c = this.map.getCenter();
    const elevation = await this.elevationAt(c.lng, c.lat);
    const { measures, model } = this.data;
    const cm = elevation === null ? NaN : blend(depthAt(fitAt(c.lat, c.lng, measures), elevation), model(c.lat, c.lng) + correctionAt(c.lat, c.lng, measures, model));
    if (!this.box.checked) return;
    // Non dice se al centro la neve c'è: quello lo mostra il satellite.
    this.status.textContent = Number.isNaN(cm) ? '' : `centro, ${Math.round(elevation!)} m: ~${Math.round(cm / 10) * 10} cm`;
  }

  private draw(): void {
    if (!this.data || !this.active || !this.box.checked) return;
    try {
      if (!this.map.getSource(DEPTH_LAYER_ID)) this.map.addSource(DEPTH_LAYER_ID, { type: 'raster', tiles: [`${PROTOCOL}://{z}/{x}/{y}?k=${this.version}`], tileSize: 512, minzoom: SAT_MIN_Z, maxzoom: HD_DEM.maxzoom, attribution: SNOW_ATTRIBUTION });
      if (!this.map.getLayer(DEPTH_LAYER_ID)) this.map.addLayer({ id: DEPTH_LAYER_ID, type: 'raster', source: DEPTH_LAYER_ID, paint: { 'raster-fade-duration': 0 } }, this.beforeLayer());
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  private remove(): void {
    if (this.map.getLayer(DEPTH_LAYER_ID)) this.map.removeLayer(DEPTH_LAYER_ID);
    if (this.map.getSource(DEPTH_LAYER_ID)) this.map.removeSource(DEPTH_LAYER_ID);
  }
}

/** Colora i pixel dove il satellite vede neve; `sat`: pixel RGBA della sua tessera, n×n. */
export function paintDepth(measures: readonly Measure[], model: ModelDepth, sat: Uint8ClampedArray, heights: Float32Array, b: { minX: number; minY: number; maxX: number; maxY: number }, n: number, out: Uint8ClampedArray): void {
  const m = Math.ceil(n / STEP) + 1;
  /** Per nodo: la regressione sulle stazioni e il modello corretto. */
  const nodes: { fit: Fit | null; model: number }[] = [];
  for (let j = 0; j < m; j++) {
    const lat = (2 * Math.atan(Math.exp((b.maxY - ((j * STEP + 0.5) / n) * (b.maxY - b.minY)) / R)) - Math.PI / 2) * (180 / Math.PI);
    for (let i = 0; i < m; i++) {
      const lng = ((b.minX + ((i * STEP + 0.5) / n) * (b.maxX - b.minX)) / R) * (180 / Math.PI);
      nodes.push({ fit: fitAt(lat, lng, measures), model: model(lat, lng) + correctionAt(lat, lng, measures, model) });
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = j * n + i;
      if (!isSnowPixel(sat[p * 4], sat[p * 4 + 2], sat[p * 4 + 3])) continue;
      const k = Math.floor(j / STEP) * m + Math.floor(i / STEP);
      const fx = (i % STEP) / STEP;
      const fy = (j % STEP) / STEP;
      const at = (node: (typeof nodes)[number]): number => blend(depthAt(node.fit, heights[p]), node.model);
      const a = at(nodes[k]);
      const c = at(nodes[k + 1]);
      const d = at(nodes[k + m]);
      const e = at(nodes[k + m + 1]);
      const cm = (a * (1 - fx) + c * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
      if (!Number.isNaN(cm)) out.set(DEPTH_COLORS[Math.max(0, band(cm, DEPTH_STEPS_CM))], p * 4);
    }
  }
}

function registerProtocol(dem: HdDem, current: () => Data | null): void {
  const heights = new LruCache<string, Promise<Float32Array>>(48);
  addProtocol(PROTOCOL, async (params, abort) => {
    const [, z, x, y] = /(\d+)\/(\d+)\/(\d+)/.exec(params.url)!.map(Number);
    const n = HD_TILE_SIZE;
    const canvas = new OffscreenCanvas(n, n);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const data = current();
    if (data && z >= SAT_MIN_Z) {
      const key = `${z}/${x}/${y}`;
      let ground = heights.get(key);
      if (!ground) {
        ground = dem.pixelHeights(z, x, y);
        ground.catch(() => heights.delete(key));
        heights.set(key, ground);
      }
      // Le stesse tessere dello strato neve del satellite; oltre il suo livello, la parte della tessera che copre questa.
      const up = Math.max(0, z - SAT_MAX_Z);
      const res = await fetch(`${data.workerUrl}/snow/snow/${data.date}/${z - up}/${x >> up}/${y >> up}.png?v=${SNOW_VERSION}`, { signal: abort.signal });
      if (res.ok) {
        const image = await createImageBitmap(await res.blob());
        const size = image.width / 2 ** up;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, (x % 2 ** up) * size, (y % 2 ** up) * size, size, size, 0, 0, n, n);
        image.close();
        const sat = ctx.getImageData(0, 0, n, n).data;
        const out = ctx.createImageData(n, n);
        paintDepth(data.measures, data.model, sat, await ground, tileBounds3857(z, x, y), n, out.data);
        ctx.putImageData(out, 0, 0);
      }
    }
    return { data: canvas.transferToImageBitmap() };
  });
}
