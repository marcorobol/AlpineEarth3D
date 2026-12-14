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

/** Tessera scaricata: dati da dare alla mappa (null = nessun dato), celle del tutto opache (1), nessun pixel visibile. */
export interface TileRecord {
  data: ArrayBuffer | null;
  grid: Uint8Array;
  empty: boolean;
}

export const EMPTY_RECORD: TileRecord = { data: null, grid: NONE, empty: true };

/**
 * Controllo a monte: prima di chiedere una tessera si guarda l'antenata PROBE_LEVELS livelli sopra (256 tessere),
 * ma non sotto il minzoom della fonte.
 * Se è vuota (404 o tutta trasparente) la fonte lì non ha nulla e non si chiede altro. Misurato 2026-12-09 a Zermatt
 * (dentro i riquadri di IGN Francia e AGEA, fuori dai due paesi): 39 risposte 404 su 39 per ciascuna delle due.
 * Non per la PAT, il cui filtro del bianco alle panoramiche è approssimativo.
 */
export const PROBE_LEVELS = 4;
const PROBE_MINZOOM = 6;

/** True se nessun pixel è visibile (alfa 0 ovunque). */
export function allTransparent(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 0) return false;
  return true;
}

const fromImage = (data: ArrayBuffer, img: ImageData): TileRecord => ({
  data,
  grid: opacityGrid(img.data, img.width, img.height),
  empty: allTransparent(img.data),
});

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
    return fromImage(r.cleared ? await pngFrom(img) : await r.blob.arrayBuffer(), img);
  }
  const url = expandTemplate(tpl, z, x, y);
  if (s.whiteNoData) {
    const r = await fetchMaskedImage(url, signal, fetchFn, s.blackNoData);
    if (!r) return EMPTY_RECORD;
    return fromImage(r.cleared ? await pngFrom(r.img) : await r.blob.arrayBuffer(), r.img);
  }
  const res = await fetchFn(url, { signal });
  if (res.status === 404) return EMPTY_RECORD;
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${s.id}`);
  const data = await res.arrayBuffer();
  // JPEG: nessuna trasparenza, opaca per intero senza decodificarla.
  if (isJpeg(new Uint8Array(data, 0, Math.min(2, data.byteLength)))) return { data, grid: FULL, empty: false };
  return fromImage(data, await decode(new Blob([data])));
}

interface Entry {
  p: Promise<TileRecord>;
  ctrl: AbortController;
  /** Richieste interrompibili in attesa; `pinned` se qualcuno l'aspetta senza poterla interrompere. */
  waiting: number;
  pinned: boolean;
  done: boolean;
  /** Valore, quando è arrivato. */
  value?: TileRecord;
}

export interface CascadeOptions {
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
  /** Livelli ancora risalibili su 404 (interno: limita la catena delle antenate). */
  fallbackLeft?: number;
}

/** Porzione (ox, oy) di 2^d × 2^d dell'antenata, ingrandita a tessera intera. */
async function upscale(anc: TileRecord, d: number, ox: number, oy: number): Promise<TileRecord> {
  const bmp = await createImageBitmap(new Blob([anc.data!]));
  const k = 2 ** d;
  const w = bmp.width / k;
  const h = bmp.height / k;
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, ox * w, oy * h, w, h, 0, 0, c.width, c.height);
  bmp.close();
  const grid = descendantGrid(anc.grid, d, ox, oy);
  const opaque = grid.every((v) => v === 1);
  const blob = await c.convertToBlob(opaque ? { type: 'image/jpeg', quality: 0.92 } : { type: 'image/png' });
  return { data: await blob.arrayBuffer(), grid, empty: false };
}

/** Tessere scaricate per fonte: le chiede la mappa per disegnarle e le legge la cascata per decidere. */
export class CascadeTiles {
  private readonly cache: LruCache<string, Entry>;
  /** Tessere non scaricate perché coperte (statistiche e prove). */
  skipped = 0;
  /**
   * Esito dell'ultima risposta alla mappa per tessera (fonte/z/x/y): true se ha dato pixel visibili, false se coperta
   * dalle fonti sopra, vuota o assente. Serve alle attribuzioni: una fonte va citata solo se si vede (2026-12-12).
   */
  private readonly drawnTiles = new LruCache<string, boolean>(8192);
  /**
   * Tessere (fonte/z/x/y) con un figlio in 404, per le fonti con `parentFallback`: i fratelli vanno subito
   * all'antenata invece di chiedere a loro volta (la copertura di un livello di solito va per zone).
   */
  private readonly noChildren = new LruCache<string, true>(4096);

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
      entry.p = this.load(s, z, x, y, ctrl.signal, o.fetchFn ?? fetch, o.fallbackLeft ?? s.parentFallback ?? 0).then(
        (v) => ((entry.value = v), v),
      ).finally(() => (entry.done = true));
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

  /** Tessera della fonte; su 404, con `parentFallback`, l'antenata più vicina ingrandita. */
  private async load(s: ImagerySource, z: number, x: number, y: number, signal: AbortSignal, fetchFn: typeof fetch, left: number): Promise<TileRecord> {
    const parentKey = `${s.id}/${z - 1}/${x >> 1}/${y >> 1}`;
    const canClimb = left > 0 && z - 1 >= (s.minzoom ?? 0);
    if (!canClimb || !this.noChildren.peek(parentKey)) {
      const rec = await loadRecord(s, z, x, y, signal, fetchFn);
      // Solo il 404 (nessun dato) fa risalire; una tessera trasparente è una risposta vera.
      if (rec.data !== null || !canClimb) return rec;
      this.noChildren.set(parentKey, true);
    }
    const anc = await this.record(s, z - 1, x >> 1, y >> 1, { fetchFn, fallbackLeft: left - 1 });
    return anc.data && !anc.empty ? upscale(anc, 1, x & 1, y & 1) : EMPTY_RECORD;
  }

  /**
   * True se si sa che la fonte non ha nulla nella tessera: un'antenata già in cache è vuota, oppure lo è quella
   * PROBE_LEVELS livelli sopra (chiesta se manca). Una richiesta di controllo in errore conta come "non si sa".
   */
  async knownEmpty(s: ImagerySource, z: number, x: number, y: number, o: CascadeOptions = {}): Promise<boolean> {
    if (s.tiles[0].startsWith(PAT_PREFIX)) return false;
    for (let d = 1; d <= z; d++) if (this.cache.peek(`${s.id}/${z - d}/${x >> d}/${y >> d}`)?.value?.empty) return true;
    // Mai sotto il minzoom della fonte: lì può mostrare altro (IGN fino a z12 ha un satellitare anche fuori dalla Francia).
    const pz = Math.max(z - PROBE_LEVELS, s.minzoom ?? 0, PROBE_MINZOOM);
    if (pz >= z) return false;
    const d = z - pz;
    try {
      return (await this.record(s, pz, x >> d, y >> d, o)).empty;
    } catch (err) {
      if (o.signal?.aborted) throw err;
      return false;
    }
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
        if (await this.knownEmpty(a, z - d, x >> d, y >> d, o)) continue;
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
    const key = `${req.id}/${req.z}/${req.x}/${req.y}`;
    if ((await this.coveredAbove(req, o)) || (await this.knownEmpty(s, req.z, req.x, req.y, o))) {
      this.skipped++;
      this.drawnTiles.set(key, false);
      return null;
    }
    const rec = await this.record(s, req.z, req.x, req.y, o);
    this.drawnTiles.set(key, rec.data !== null && !rec.empty);
    return rec.data;
  }

  /** La tessera della fonte data alla mappa aveva pixel visibili? undefined se non è (ancora) stata chiesta. */
  drew(id: string, z: number, x: number, y: number): boolean | undefined {
    return this.drawnTiles.peek(`${id}/${z}/${x}/${y}`);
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
