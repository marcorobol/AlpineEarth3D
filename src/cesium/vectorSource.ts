import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { FetchSource, PMTiles } from 'pmtiles';
import { LruCache } from '../lib/async';

/** Punto in coordinate di tessera (0…extent). */
export interface TilePoint {
  x: number;
  y: number;
}

export interface TileFeature {
  /** 1 punto, 2 linea, 3 poligono (come le tessere vettoriali). */
  type: 1 | 2 | 3;
  properties: Record<string, unknown>;
  id?: number | string;
  geometry: TilePoint[][];
}

export interface DecodedTile {
  extent: number;
  layers: Map<string, TileFeature[]>;
}

/** Decodifica una tessera vettoriale (MVT/protobuf, già decompressa). */
export function decodeTile(buf: ArrayBuffer): DecodedTile {
  const tile = new VectorTile(new PbfReader(buf));
  const layers = new Map<string, TileFeature[]>();
  let extent = 4096;
  for (const [name, layer] of Object.entries(tile.layers)) {
    extent = layer.extent;
    const features: TileFeature[] = [];
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      features.push({ type: f.type as 1 | 2 | 3, properties: f.properties, id: f.id, geometry: f.loadGeometry().map((ring) => ring.map((p) => ({ x: p.x, y: p.y }))) });
    }
    layers.set(name, features);
  }
  return { extent, layers };
}

/** Sorgente di tessere vettoriali: PMTiles o modello `{z}/{x}/{y}`. Le tessere decodificate stanno in cache. */
export class VectorSource {
  private readonly cache = new LruCache<string, Promise<DecodedTile | null>>(96);

  constructor(
    private readonly fetchRaw: (z: number, x: number, y: number) => Promise<ArrayBuffer | null>,
    readonly minzoom: number,
    readonly maxzoom: number,
  ) {}

  tile(z: number, x: number, y: number): Promise<DecodedTile | null> {
    const key = `${z}/${x}/${y}`;
    let p = this.cache.get(key);
    if (!p) {
      p = this.fetchRaw(z, x, y).then((b) => (b ? decodeTile(b) : null));
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
    }
    return p;
  }

  static fromPmtiles(url: string, maxzoom = 14): VectorSource {
    const pm = new PMTiles(new FetchSource(url));
    return new VectorSource(async (z, x, y) => (await pm.getZxy(z, x, y))?.data ?? null, 0, maxzoom);
  }

  /** TileJSON (es. OpenFreeMap): si legge il modello degli indirizzi e i livelli. */
  static async fromTileJson(url: string): Promise<VectorSource> {
    const tj = (await (await fetch(url)).json()) as { tiles: string[]; minzoom?: number; maxzoom?: number };
    const template = tj.tiles[0];
    return new VectorSource(
      async (z, x, y) => {
        const r = await fetch(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
        return r.ok ? r.arrayBuffer() : null;
      },
      tj.minzoom ?? 0,
      tj.maxzoom ?? 14,
    );
  }
}
