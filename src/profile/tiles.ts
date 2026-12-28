/** Geometria intera di un itinerario da un archivio PMTiles: le tessere a schermo ne hanno solo dei pezzi. */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import { chain, clipLine, type Line, type LngLat } from './geometry';

const MAX_TILES = 160;
const archives = new Map<string, PMTiles>();

export type Match = (properties: Record<string, unknown>) => boolean;

/** Pezzi del percorso, seguiti di tessera in tessera a partire dai punti `seeds`, ricuciti in catene. */
export async function routeFromTiles(url: string, seeds: LngLat[], match: Match, layer = 'track'): Promise<Line[]> {
  let archive = archives.get(url);
  if (!archive) archives.set(url, (archive = new PMTiles(url)));
  const z = (await archive.getHeader()).maxZoom;
  const n = 2 ** z;
  const lat2y = (lat: number): number => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const queue = [...new Set(seeds.map(([lng, lat]) => `${Math.floor(((lng + 180) / 360) * n)}/${Math.floor(lat2y(lat))}`))];
  const seen = new Set(queue);
  const pieces: Line[] = [];
  for (let i = 0; i < queue.length && i < MAX_TILES; i++) {
    const [x, y] = queue[i].split('/').map(Number);
    const res = await archive.getZxy(z, x, y);
    const vt = res ? new VectorTile(new PbfReader(new Uint8Array(res.data))).layers[layer] : undefined;
    if (!vt) continue;
    const toLngLat = ([px, py]: [number, number]): LngLat => [((x + px / vt.extent) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / vt.extent)) / n))) * 180) / Math.PI];
    for (let k = 0; k < vt.length; k++) {
      const f = vt.feature(k);
      if (f.type !== 2 || !match(f.properties)) continue;
      for (const line of f.loadGeometry()) {
        const { parts, outside } = clipLine(line, vt.extent);
        pieces.push(...parts.map((p) => p.map(toLngLat)));
        for (const [dx, dy] of outside) {
          const key = `${x + dx}/${y + dy}`;
          if (!seen.has(key)) {
            seen.add(key);
            queue.push(key);
          }
        }
      }
    }
  }
  return chain(pieces);
}
