import { fuseInOrder, sourceHistogram } from './grid';
import { sampleTile, type DemLayer } from './layers';
import { decodeTerrarium, encodeTerrarium } from '../lib/terrarium';
import { LruCache } from '../lib/async';
import { lngLatTo3857, tileBounds3857 } from '../lib/mercator';
import { blockFactor, crop, NO_SIMULATION, roundHeights, simMargin, smooth, type DemSimulation } from './simulate';

export const HD_TILE_SIZE = 256;

export interface TileInfo {
  z: number;
  x: number;
  y: number;
  src: Uint8Array;
  histogram: number[];
  ms: number;
}

/**
 * DEM "HD" fuso (indipendente dal renderer: usato da MapLibre e dal prototipo CesiumJS): per ogni pixel della tessera usa il primo strato valido nell'ordine
 * dato (es. BZ 0,5 m → BZ 2,5 m → Mapterhorn). Gli strati si leggono in ordine e ci si ferma quando la tessera è piena. Le tessere sono memorizzate per URL,
 * quindi terreno e hillshade (due sorgenti MapLibre) non duplicano le richieste.
 */
export class HdDem {
  private readonly tiles = new LruCache<string, Promise<ArrayBuffer>>(384);
  private readonly info = new LruCache<string, TileInfo>(1024);
  private stats = { tiles: 0, totalMs: 0 };

  constructor(readonly layers: DemLayer[]) {}

  /** Simulazione attiva (sessione): passo più grossolano e arrotondamento delle quote. */
  private sim: DemSimulation = NO_SIMULATION;

  /** Cambia la simulazione e svuota le tessere già costruite (il chiamante ricarica le sorgenti della mappa). */
  setSimulation(sim: DemSimulation): void {
    this.sim = sim;
    this.tiles.clear();
    this.info.clear();
  }

  tile(z: number, x: number, y: number): Promise<ArrayBuffer> {
    const key = `${z}/${x}/${y}`;
    let p = this.tiles.get(key);
    if (!p) {
      p = this.build(z, x, y);
      p.catch(() => this.tiles.delete(key));
      this.tiles.set(key, p);
    }
    return p;
  }

  /** La tessera se è in cache o in costruzione, senza costruirla (es. vicine per le pendenze). */
  peek(z: number, x: number, y: number): Promise<ArrayBuffer> | undefined {
    return this.tiles.get(`${z}/${x}/${y}`);
  }

  /**
   * Quote ai centri dei pixel della tessera (NaN = dato assente), decodificate dalla tessera in cache:
   * per chi deriva dalla stessa griglia (pendenze) senza nuove richieste agli strati.
   */
  async pixelHeights(z: number, x: number, y: number): Promise<Float32Array> {
    const n = HD_TILE_SIZE;
    const buf = await this.tile(z, x, y);
    const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const px = ctx.getImageData(0, 0, n, n).data;
    bmp.close();
    // Nella tessera il dato assente è codificato come 0 m: lo distingue l'indice dello strato.
    const src = this.info.get(`${z}/${x}/${y}`)?.src;
    const out = new Float32Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = src?.[i] === 255 ? NaN : decodeTerrarium(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    return out;
  }

  private async build(z: number, x: number, y: number): Promise<ArrayBuffer> {
    const t0 = performance.now();
    const n = HD_TILE_SIZE;
    const { elev, src } = await this.fused(z, x, y, n);
    roundHeights(elev, this.sim.roundM);
    const canvas = new OffscreenCanvas(n, n);
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(n, n);
    encodeTerrarium(elev, img.data);
    ctx.putImageData(img, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const ms = performance.now() - t0;
    this.stats.tiles++;
    this.stats.totalMs += ms;
    this.info.set(`${z}/${x}/${y}`, { z, x, y, src, histogram: sourceHistogram(src, this.layers.length), ms });
    return blob.arrayBuffer();
  }

  /**
   * Quote fuse della tessera n×n. Con un passo simulato si legge un margine attorno, si filtra e si ritaglia: così le
   * tessere vicine combaciano.
   */
  private async fused(z: number, x: number, y: number, n: number): Promise<{ elev: Float32Array; src: Uint8Array }> {
    const b = tileBounds3857(z, x, y);
    // Lato a terra del pixel al centro della tessera.
    const lat = Math.atan(Math.sinh((b.minY + b.maxY) / 2 / 6378137));
    const k = blockFactor(this.sim.stepM, ((b.maxX - b.minX) / n) * Math.cos(lat));
    const pad = simMargin(k);
    if (!pad) return fuseInOrder(this.layers, (l) => sampleTile(l, z, x, y, n), n * n);
    const m = n + 2 * pad;
    const d = ((b.maxX - b.minX) / n) * pad;
    const box = { minX: b.minX - d, maxX: b.maxX + d, minY: b.minY - d, maxY: b.maxY + d };
    const { elev, src } = await fuseInOrder(this.layers, (l) => l.sampleBox(box, m, z), m * m);
    smooth(elev, m, k);
    const keep = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) keep.set(src.subarray((y + pad) * m + pad, (y + pad) * m + pad + n), y * n);
    return { elev: crop(elev, m, pad), src: keep };
  }

  /**
   * Griglia m×m di quote con il primo e l'ultimo campione SUI bordi della tessera (z, x, y),
   * come richiesto dagli heightmap di CesiumJS (tessere adiacenti condividono i bordi).
   * Equivale ai centri pixel di un riquadro allargato di mezzo passo. null = nessun dato.
   */
  async heights(z: number, x: number, y: number, m: number): Promise<Float32Array | null> {
    const t0 = performance.now();
    const b = tileBounds3857(z, x, y);
    const half = (b.maxX - b.minX) / (m - 1) / 2;
    const box = { minX: b.minX - half, maxX: b.maxX + half, minY: b.minY - half, maxY: b.maxY + half };
    const { elev, src } = await fuseInOrder(this.layers, (l) => l.sampleBox(box, m, z), m * m);
    let valid = 0;
    for (const v of elev) if (Number.isFinite(v)) valid++;
    this.stats.tiles++;
    this.stats.totalMs += performance.now() - t0;
    this.lastSrc = { z, x, y, src, m };
    if (!valid) return null;
    if (valid < elev.length) for (let i = 0; i < elev.length; i++) if (!Number.isFinite(elev[i])) elev[i] = 0;
    return elev;
  }

  /** Ultima griglia costruita da heights(): indice dello strato per campione (statistiche). */
  lastSrc: { z: number; x: number; y: number; src: Uint8Array; m: number } | null = null;

  /** Strato usato per il pixel che contiene (lng, lat), dalla tessera più dettagliata in cache. */
  layerAt(lng: number, lat: number, maxZ = 18): { layer: DemLayer | null; z: number } | null {
    const [mx, my] = lngLatTo3857(lng, lat);
    for (let z = maxZ; z >= 0; z--) {
      const size = tileBounds3857(z, 0, 0);
      const span = size.maxX - size.minX;
      const x = Math.floor((mx - size.minX) / span);
      const y = Math.floor((size.maxY - my) / span);
      const info = this.info.get(`${z}/${x}/${y}`);
      if (!info) continue;
      const b = tileBounds3857(z, x, y);
      const i = Math.min(HD_TILE_SIZE - 1, Math.floor(((mx - b.minX) / span) * HD_TILE_SIZE));
      const j = Math.min(HD_TILE_SIZE - 1, Math.floor(((b.maxY - my) / span) * HD_TILE_SIZE));
      const s = info.src[j * HD_TILE_SIZE + i];
      return { layer: s === 255 ? null : this.layers[s], z };
    }
    return null;
  }

  /**
   * Strati che hanno dato almeno un pixel alla tessera (z, x, y) già costruita, nell'ordine di priorità; undefined se
   * la tessera non è (ancora) in memoria. Per citare solo le fonti del terreno davvero usate.
   */
  layersIn(z: number, x: number, y: number): DemLayer[] | undefined {
    const h = this.info.peek(`${z}/${x}/${y}`)?.histogram;
    return h && this.layers.filter((_, i) => h[i] > 0);
  }

  averageBuildMs(): number {
    return this.stats.tiles ? this.stats.totalMs / this.stats.tiles : 0;
  }

  builtTiles(): number {
    return this.stats.tiles;
  }
}
