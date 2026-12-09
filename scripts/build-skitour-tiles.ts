/**
 * Tessere vettoriali delle tracce dei topo di skitour.fr (scripts/skitour/fetch_topos.py, fase geojsonl) in un
 * archivio PMTiles (MVT). Due strati: `track` (linee, da TRACK_ZOOM) e `start` (primo punto di ogni traccia, per la
 * vista d'insieme e per il clic). Dati CC BY-SA 4.0 di skitour.fr e autori: l'archivio è un adattamento sotto la
 * stessa licenza (vedi README, "Licenza").
 *
 *   npm run tiles:skitour -- data/raw/skitour/skitour-topos.geojsonl data/tiles/skitour-topos.pmtiles
 */
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const MIN_ZOOM = 6;
const TRACK_ZOOM = 9;
const MAX_ZOOM = 14;

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('uso: npm run tiles:skitour -- <skitour-topos.geojsonl> <file.pmtiles>');
  process.exit(1);
}

type Line = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString, Record<string, string | number>>;
type Point = GeoJSON.Feature<GeoJSON.Point, Record<string, string | number>>;
const tracks: Line[] = [];
const starts: Point[] = [];
const bounds: [number, number, number, number] = [180, 90, -180, -90];
const parts = (f: Line) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates);
for await (const line of createInterface({ input: createReadStream(src) })) {
  if (!line) continue;
  const f = JSON.parse(line) as Line;
  tracks.push(f);
  starts.push({ type: 'Feature', properties: f.properties, geometry: { type: 'Point', coordinates: parts(f)[0][0] } });
  for (const p of parts(f))
    for (const [x, y] of p) {
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.max(bounds[3], y);
    }
}
console.log(`tracce ${tracks.length}; riquadro ${bounds.map((v) => v.toFixed(3)).join(', ')}`);

const opts = { maxZoom: MAX_ZOOM, indexMaxZoom: 0, tolerance: 3, buffer: 64 };
const collection = (fs: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: fs });
const index = { track: new GeoJSONVT(collection(tracks), opts), start: new GeoJSONVT(collection(starts), opts) };

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z);
};
const tiles: PmTile[] = [];
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
  const keys = new Set<number>();
  const n = 2 ** z;
  const addBox = (w: number, s: number, e: number, no: number) => {
    for (let x = lon2x(w, z); x <= lon2x(e, z); x++) for (let y = lat2y(no, z); y <= lat2y(s, z); y++) keys.add(x * n + y);
  };
  for (const f of starts) addBox(f.geometry.coordinates[0], f.geometry.coordinates[1], f.geometry.coordinates[0], f.geometry.coordinates[1]);
  if (z >= TRACK_ZOOM)
    for (const f of tracks) {
      let w = 180, s = 90, e = -180, no = -90;
      for (const p of parts(f)) for (const [x, y] of p) {
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); no = Math.max(no, y);
      }
      addBox(w, s, e, no);
    }
  let count = 0;
  for (const k of keys) {
    const x = Math.floor(k / n), y = k % n;
    const layers: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {};
    for (const name of z >= TRACK_ZOOM ? (['track', 'start'] as const) : (['start'] as const)) {
      const t = index[name].getTile(z, x, y);
      if (t && t.features.length) layers[name] = t;
    }
    if (!Object.keys(layers).length) continue;
    tiles.push({ z, x, y, data: gzipSync(fromGeojsonVt(layers, { version: 2, extent: 4096 })) });
    count++;
  }
  console.log(`z${z}: ${count} tessere`);
}

const fields = { id: 'Number', name: 'String', author: 'String', massif: 'String', dup: 'String', ski: 'String', expo: 'String', diff: 'String', ori: 'String' };
const metadata = {
  name: 'Topo di scialpinismo skitour.fr',
  attribution: '© skitour.fr e autori (CC BY-SA 4.0)',
  vector_layers: [
    { id: 'track', minzoom: TRACK_ZOOM, maxzoom: MAX_ZOOM, fields },
    { id: 'start', minzoom: MIN_ZOOM, maxzoom: MAX_ZOOM, fields },
  ],
  source: src.split('/').pop(),
  built: new Date().toISOString().slice(0, 10),
};
writeFileSync(out, buildPmtiles(tiles, { bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata, tileType: 1, tileCompression: 2 }));
console.log(`${tiles.length} tessere → ${out} ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
