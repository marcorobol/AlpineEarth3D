import { addProtocol } from 'maplibre-gl';
import type { ImagerySource } from '../config/sources';
import { LruCache } from '../lib/async';
import { m3857ToLngLat, tileBounds3857 } from '../lib/mercator';
import { resolvePatUrl } from '../lib/patUrl';
import { expandTemplate } from '../offline/tiles';
import { fetchPatImage, PAT_PROTOCOL } from './patProtocol';
import { emptyTile, fetchMaskedImage } from './whiteMaskProtocol';

/**
 * `cascade://<fonte>/{z}/{x}/{y}?sopra=a,b`: foto aeree a cascata. Prima di chiedere una tessera si guardano le
 * tessere delle fonti disegnate sopra (dalla più alta): se insieme la coprono tutta con pixel opachi, la tessera
 * non si scarica e si restituisce una tessera vuota. Così in Italia, sotto AGEA, non partono le richieste a Esri e
 * Sentinel-2; in Trentino con il 2015 solo quelle della Provincia. Le tessere delle fonti sopra sono le stesse che la
 * mappa chiede per disegnarle (cache condivisa), quindi il controllo non aggiunge richieste.
 * Costo: ai bordi delle coperture la tessera di sotto parte solo dopo quelle di sopra (latenza in serie).
 */
export const CASCADE_PROTOCOL = 'cascade';

/** Celle per lato della griglia di copertura di una tessera (16×16 celle da 16 px per le tessere da 256). */
export const GRID = 16;
const CELLS = GRID * GRID;
const FULL = new Uint8Array(CELLS).fill(1);
const NONE = new Uint8Array(CELLS);

/** Tessera scaricata: dati da dare alla mappa (null = nessun dato) e celle del tutto opache (1). */
export interface TileRecord {
  data: ArrayBuffer | null;
  grid: Uint8Array;
}

export const EMPTY_RECORD: TileRecord = { data: null, grid: NONE };

export function cascadeUrl(id: string, above: readonly string[]): string {
  return `${CASCADE_PROTOCOL}://${id}/{z}/{x}/{y}${above.length ? `?sopra=${above.join(',')}` : ''}`;
}

export interface CascadeRequest {
  id: string;
  z: number;
  x: number;
  y: number;
  /** Fonti disegnate sopra, dalla più alta. */
  above: string[];
}

export function parseCascadeUrl(url: string): CascadeRequest | null {
  const m = new RegExp(`^${CASCADE_PROTOCOL}://([^/?]+)/(\\d+)/(\\d+)/(\\d+)(?:\\?sopra=([^&]*))?$`).exec(url);
  if (!m) return null;
  return { id: m[1], z: +m[2], x: +m[3], y: +m[4], above: m[5] ? m[5].split(',').filter(Boolean) : [] };
}

/** Celle opache (alfa 255 in ogni pixel della cella) di un'immagine RGBA. */
export function opacityGrid(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const grid = new Uint8Array(CELLS).fill(1);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(GRID - 1, Math.floor((y * GRID) / h));
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] === 255) continue;
      grid[gy * GRID + Math.min(GRID - 1, Math.floor((x * GRID) / w))] = 0;
    }
  }
  return grid;
}

/**
 * Celle della tessera discendente (d livelli sotto, scostamento ox, oy in [0, 2^d)) coperte dalla griglia
 * dell'antenata: una cella è coperta se lo sono tutte le celle dell'antenata che tocca.
 */
export function descendantGrid(grid: Uint8Array, d: number, ox: number, oy: number): Uint8Array {
  if (d === 0) return grid;
  const k = 2 ** d;
  const out = new Uint8Array(CELLS);
  const span = (o: number, i: number): [number, number] => [Math.floor((o * GRID + i) / k), Math.ceil((o * GRID + i + 1) / k) - 1];
  for (let j = 0; j < GRID; j++) {
    const [b0, b1] = span(oy, j);
    for (let i = 0; i < GRID; i++) {
      const [a0, a1] = span(ox, i);
      let all = 1;
      for (let b = b0; b <= b1 && all; b++) for (let a = a0; a <= a1; a++) if (!grid[b * GRID + a]) { all = 0; break; }
      out[j * GRID + i] = all;
    }
  }
  return out;
}

function tileIntersects(z: number, x: number, y: number, b: [number, number, number, number]): boolean {
  const t = tileBounds3857(z, x, y);
  const [w, s] = m3857ToLngLat(t.minX, t.minY);
  const [e, n] = m3857ToLngLat(t.maxX, t.maxY);
  return w < b[2] && e > b[0] && s < b[3] && n > b[1];
}

const isJpeg = (b: Uint8Array): boolean => b.length >= 2 && b[0] === 0xff && b[1] === 0xd8;

async function pngFrom(img: ImageData): Promise<ArrayBuffer> {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d')!.putImageData(img, 0, 0);
  return (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

async function decode(blob: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

const PAT_PREFIX = `${PAT_PROTOCOL}://`;

/** URL reale (quello che vede il service worker) della tessera di una fonte. */
export function realTileUrl(s: ImagerySource, z: number, x: number, y: number): string {
  const u = expandTemplate(s.tiles[0], z, x, y);
  return u.startsWith(PAT_PREFIX) ? resolvePatUrl(u.slice(PAT_PREFIX.length), location.origin, import.meta.env.VITE_PAT_WMS_PROXY).href : u;
}

async function loadRecord(s: ImagerySource, z: number, x: number, y: number, signal: AbortSignal, fetchFn: typeof fetch): Promise<TileRecord> {
  const tpl = s.tiles[0];
  if (tpl.startsWith(PAT_PREFIX)) {
    const r = await fetchPatImage(expandTemplate(tpl.slice(PAT_PREFIX.length), z, x, y), signal, fetchFn);
    const img = r.img ?? (await decode(r.blob));
    return { data: r.cleared ? await pngFrom(img) : await r.blob.arrayBuffer(), grid: opacityGrid(img.data, img.width, img.height) };
  }
  const url = expandTemplate(tpl, z, x, y);
  if (s.whiteNoData) {
    const r = await fetchMaskedImage(url, signal, fetchFn);
    if (!r) return EMPTY_RECORD;
    return { data: r.cleared ? await pngFrom(r.img) : await r.blob.arrayBuffer(), grid: opacityGrid(r.img.data, r.img.width, r.img.height) };
  }
  const res = await fetchFn(url, { signal });
  if (res.status === 404) return EMPTY_RECORD;
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${s.id}`);
  const data = await res.arrayBuffer();
  // JPEG: nessuna trasparenza, opaca per intero senza decodificarla.
  if (isJpeg(new Uint8Array(data, 0, Math.min(2, data.byteLength)))) return { data, grid: FULL };
  const img = await decode(new Blob([data]));
  return { data, grid: opacityGrid(img.data, img.width, img.height) };
}

interface Entry {
  p: Promise<TileRecord>;
  ctrl: AbortController;
  /** Richieste interrompibili in attesa; `pinned` se qualcuno l'aspetta senza poterla interrompere. */
  waiting: number;
  pinned: boolean;
  done: boolean;
}

export interface CascadeOptions {
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

/** Tessere scaricate per fonte: le chiede la mappa per disegnarle e le legge la cascata per decidere. */
export class CascadeTiles {
  private readonly cache: LruCache<string, Entry>;
  /** Tessere non scaricate perché coperte (statistiche e prove). */
  skipped = 0;

  constructor(
    private readonly lookup: (id: string) => ImagerySource | undefined,
    capacity = 320,
  ) {
    this.cache = new LruCache(capacity);
  }

  /** Tessera della fonte, condivisa: si interrompe solo se la interrompono tutti quelli che la aspettano. */
  record(s: ImagerySource, z: number, x: number, y: number, o: CascadeOptions = {}): Promise<TileRecord> {
    const key = `${s.id}/${z}/${x}/${y}`;
    let e = this.cache.get(key);
    if (!e) {
      const ctrl = new AbortController();
      const entry: Entry = { ctrl, waiting: 0, pinned: false, done: false, p: Promise.resolve(EMPTY_RECORD) };
      entry.p = loadRecord(s, z, x, y, ctrl.signal, o.fetchFn ?? fetch).finally(() => (entry.done = true));
      entry.p.catch(() => {
        if (this.cache.get(key) === entry) this.cache.delete(key);
      });
      this.cache.set(key, entry);
      e = entry;
    }
    const entry = e;
    const signal = o.signal;
    if (!signal) {
      entry.pinned = true;
      return entry.p;
    }
    entry.waiting++;
    return new Promise<TileRecord>((resolve, reject) => {
      const leave = (): void => {
        signal.removeEventListener('abort', onAbort);
        entry.waiting--;
      };
      const onAbort = (): void => {
        leave();
        if (entry.waiting === 0 && !entry.pinned && !entry.done) {
          entry.ctrl.abort();
          if (this.cache.get(key) === entry) this.cache.delete(key);
        }
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort);
      entry.p.then(
        (v) => {
          leave();
          resolve(v);
        },
        (err) => {
          leave();
          reject(err);
        },
      );
    });
  }

  /**
   * True se le fonti sopra coprono per intero la tessera. Si guardano dalla più alta e ci si ferma appena
   * l'unione delle celle opache è completa; una fonte sopra in errore conta come "non copre".
   */
  async coveredAbove(req: CascadeRequest, o: CascadeOptions = {}): Promise<boolean> {
    const { z, x, y } = req;
    const union = new Uint8Array(CELLS);
    let covered = 0;
    for (const id of req.above) {
      const a = this.lookup(id);
      if (!a) continue;
      if (z < (a.minzoom ?? 0)) continue; // a questo livello la fonte sopra non si disegna
      if (a.bounds && !tileIntersects(z, x, y, a.bounds)) continue;
      // Oltre il suo livello massimo la mappa ingrandisce la tessera antenata: si legge quella.
      const d = Math.max(0, z - a.maxzoom);
      let rec: TileRecord;
      try {
        rec = await this.record(a, z - d, x >> d, y >> d, o);
      } catch (err) {
        if (o.signal?.aborted) throw err;
        continue;
      }
      const g = descendantGrid(rec.grid, d, x - ((x >> d) << d), y - ((y >> d) << d));
      for (let i = 0; i < CELLS; i++) {
        if (union[i] || !g[i]) continue;
        union[i] = 1;
        covered++;
      }
      if (covered === CELLS) return true;
    }
    return false;
  }

  /** Dati della tessera richiesta, o null se è coperta dalle fonti sopra o se lì la fonte non ha nulla. */
  async resolve(req: CascadeRequest, o: CascadeOptions = {}): Promise<ArrayBuffer | null> {
    const s = this.lookup(req.id);
    if (!s) throw new Error(`Fonte sconosciuta: ${req.id}`);
    if (await this.coveredAbove(req, o)) {
      this.skipped++;
      return null;
    }
    return (await this.record(s, req.z, req.x, req.y, o)).data;
  }
}

let registered: CascadeTiles | null = null;

/** Registra il protocollo (una volta) e restituisce la cache condivisa, usata anche da "Scarica questa zona". */
export function registerCascadeProtocol(lookup: (id: string) => ImagerySource | undefined): CascadeTiles {
  if (registered) return registered;
  const tiles = new CascadeTiles(lookup);
  registered = tiles;
  addProtocol(CASCADE_PROTOCOL, async (params, abort) => {
    const req = parseCascadeUrl(params.url);
    if (!req) throw new Error(`URL non valido: ${params.url}`);
    const data = await tiles.resolve(req, { signal: abort.signal });
    // Copia: la mappa può trasferire il buffer, che resta in cache per le altre fonti.
    return { data: data ? data.slice(0) : await emptyTile() };
  });
  return tiles;
}
