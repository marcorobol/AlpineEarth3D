import { addProtocol } from 'maplibre-gl';
import { fuseByPriority, sourceHistogram } from './grid';
import type { DemLayer } from './layers';
import { encodeTerrarium } from '../lib/terrarium';
import { LruCache } from '../lib/async';
import { lngLatTo3857, tileBounds3857 } from '../lib/mercator';

export const HD_PROTOCOL = 'hddem';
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
 * DEM "HD" fuso: per ogni pixel della tessera usa il primo strato valido nell'ordine
 * dato (es. BZ 0,5 m → BZ 2,5 m → Mapterhorn). Le tessere sono memorizzate per URL,
 * quindi terreno e hillshade (due sorgenti MapLibre) non duplicano le richieste.
 */
export class HdDem {
  private readonly tiles = new LruCache<string, Promise<ArrayBuffer>>(384);
  private readonly info = new LruCache<string, TileInfo>(1024);
  private stats = { tiles: 0, totalMs: 0 };

  constructor(readonly layers: DemLayer[]) {}

  register(): void {
    addProtocol(HD_PROTOCOL, async (params) => {
      const m = /(\d+)\/(\d+)\/(\d+)/.exec(params.url);
      if (!m) throw new Error(`URL DEM non valido: ${params.url}`);
      return { data: await this.tile(+m[1], +m[2], +m[3]) };
    });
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

  private async build(z: number, x: number, y: number): Promise<ArrayBuffer> {
    const t0 = performance.now();
    const n = HD_TILE_SIZE;
    const layerData = await Promise.all(this.layers.map((l) => l.sample(z, x, y, n)));
    const { elev, src } = fuseByPriority(layerData, n * n);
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

  averageBuildMs(): number {
    return this.stats.tiles ? this.stats.totalMs / this.stats.tiles : 0;
  }

  builtTiles(): number {
    return this.stats.tiles;
  }
}
