/**
 * Tessere vettoriali degli itinerari di scialpinismo di Camptocamp.org (scripts/c2c/fetch_skitours.py) in un
 * archivio PMTiles (MVT). Due strati: `point` (un punto per itinerario, dalla vista d'insieme) e `track` (tracce
 * semplificate, da TRACK_ZOOM). Testo e dati CC BY-SA 3.0, coordinate anche ODbL: l'archivio resta sotto le stesse
 * licenze (vedi README, "Licenza").
 *
 *   npm run tiles:c2c -- data/work/c2c-skitours.geojsonl data/tiles/c2c-skitours.pmtiles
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
  console.error('uso: npm run tiles:c2c -- <c2c-skitours.geojsonl> <file.pmtiles>');
  process.exit(1);
}

type Feature = GeoJSON.Feature<GeoJSON.Point | GeoJSON.MultiLineString, Record<string, string | number>>;
const byLayer: Record<'point' | 'track', Feature[]> = { point: [], track: [] };
const bounds: [number, number, number, number] = [180, 90, -180, -90];
const coords = (f: Feature): number[][] => (f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates.flat());
for await (const line of createInterface({ input: createReadStream(src) })) {
  if (!line) continue;
  const f = JSON.parse(line) as Feature;
  const layer = f.properties.layer as 'point' | 'track';
  delete f.properties.layer;
  byLayer[layer].push(f);
  for (const [x, y] of coords(f)) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
}
console.log(`itinerari ${byLayer.point.length}, tracce ${byLayer.track.length}; riquadro ${bounds.map((v) => v.toFixed(3)).join(', ')}`);

const opts = { maxZoom: MAX_ZOOM, indexMaxZoom: 0, tolerance: 3, buffer: 64 };
const collection = (fs: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: fs });
const index = { point: new GeoJSONVT(collection(byLayer.point), opts), track: new GeoJSONVT(collection(byLayer.track), opts) };

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z);
};
const tiles: PmTile[] = [];
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
  const keys = new Set<number>();
  const n = 2 ** z;
  const names = z >= TRACK_ZOOM ? (['point', 'track'] as const) : (['point'] as const);
  for (const name of names)
    for (const f of byLayer[name]) {
      let w = 180, s = 90, e = -180, no = -90;
      for (const [x, y] of coords(f)) {
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); no = Math.max(no, y);
      }
      for (let x = lon2x(w, z); x <= lon2x(e, z); x++) for (let y = lat2y(no, z); y <= lat2y(s, z); y++) keys.add(x * n + y);
    }
  let count = 0;
  for (const k of keys) {
    const x = Math.floor(k / n), y = k % n;
    const layers: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {};
    for (const name of names) {
      const t = index[name].getTile(z, x, y);
      if (t && t.features.length) layers[name] = t;
    }
    if (!Object.keys(layers).length) continue;
    tiles.push({ z, x, y, data: gzipSync(fromGeojsonVt(layers, { version: 2, extent: 4096 })) });
    count++;
  }
  console.log(`z${z}: ${count} tessere`);
}

const fields = { id: 'Number', name: 'String', lang: 'String', emax: 'Number', dup: 'Number', ori: 'String', ski: 'String', lab: 'String', exp: 'String', q: 'String', track: 'Number' };
const metadata = {
  name: 'Itinerari di scialpinismo Camptocamp.org',
  attribution: '© Camptocamp.org e autori (CC BY-SA 3.0, coordinate anche ODbL)',
  vector_layers: [
    { id: 'point', minzoom: MIN_ZOOM, maxzoom: MAX_ZOOM, fields },
    { id: 'track', minzoom: TRACK_ZOOM, maxzoom: MAX_ZOOM, fields },
  ],
  source: src.split('/').pop(),
  built: new Date().toISOString().slice(0, 10),
};
writeFileSync(out, buildPmtiles(tiles, { bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata, tileType: 1, tileCompression: 2 }));
console.log(`${tiles.length} tessere → ${out} ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
