/**
 * Tessere vettoriali dei sentieri da GeoJSON a righe (scripts/osm/extract_trails.py) a un archivio PMTiles (MVT).
 * Due strati: `trail` (sentieri, forestali e tratti di percorsi numerati) e `piste` (piste e scialpinismo).
 * Ai livelli bassi (MIN_ZOOM…DETAIL_ZOOM-1) solo i tratti di percorsi numerati, le ferrate e le piste, per tenere
 * leggere le tessere della vista d'insieme; dal DETAIL_ZOOM tutto.
 *
 *   npm run tiles:trails -- data/work/trails.geojsonl data/tiles/osm-trails.pmtiles
 */
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const MIN_ZOOM = 9;
const DETAIL_ZOOM = 12;
const MAX_ZOOM = 14;

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('uso: npm run tiles:trails -- <trails.geojsonl> <file.pmtiles>');
  process.exit(1);
}

type Feature = GeoJSON.Feature<GeoJSON.LineString, Record<string, string | number>>;
const all: Record<'trail' | 'piste', Feature[]> = { trail: [], piste: [] };
const bounds: [number, number, number, number] = [180, 90, -180, -90];
for await (const line of createInterface({ input: createReadStream(src) })) {
  if (!line) continue;
  const f = JSON.parse(line) as Feature;
  const layer = f.properties.layer as 'trail' | 'piste';
  delete f.properties.layer;
  // Più percorsi sullo stesso tratto: "601;627" → "601 · 627", pronto per l'etichetta (anche MTB, bici, scialpinismo).
  for (const k of ['hk', 'mtbr', 'bike', 'skir']) if (typeof f.properties[k] === 'string') f.properties[k] = (f.properties[k] as string).replaceAll(';', ' · ');
  all[layer].push(f);
  for (const [x, y] of f.geometry.coordinates) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
}
console.log(`sentieri ${all.trail.length}, piste ${all.piste.length}; riquadro ${bounds.map((v) => v.toFixed(3)).join(', ')}`);

/** Visibile anche nella vista d'insieme: percorso numerato, ferrata o itinerario. */
const overview = (f: Feature) => Boolean(f.properties.hk || f.properties.mtbr || f.properties.ferrata || f.properties.skir);
const collection = (fs: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: fs });
const opts = { maxZoom: MAX_ZOOM, indexMaxZoom: 0, tolerance: 3, buffer: 64 };
const index = {
  low: { trail: new GeoJSONVT(collection(all.trail.filter(overview)), opts), piste: new GeoJSONVT(collection(all.piste), opts) },
  high: { trail: new GeoJSONVT(collection(all.trail), opts), piste: new GeoJSONVT(collection(all.piste), opts) },
};

/** Tessere toccate dal riquadro di ogni linea (sovrastima: le vuote vengono scartate). */
const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z);
};
const tiles: PmTile[] = [];
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
  const keys = new Set<number>();
  const n = 2 ** z;
  for (const f of [...all.trail.filter(z < DETAIL_ZOOM ? overview : () => true), ...all.piste]) {
    let w = 180, s = 90, e = -180, no = -90;
    for (const [x, y] of f.geometry.coordinates) {
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); no = Math.max(no, y);
    }
    for (let x = lon2x(w, z); x <= lon2x(e, z); x++) for (let y = lat2y(no, z); y <= lat2y(s, z); y++) keys.add(x * n + y);
  }
  const idx = z < DETAIL_ZOOM ? index.low : index.high;
  let count = 0;
  for (const k of keys) {
    const x = Math.floor(k / n), y = k % n;
    const layers: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {};
    for (const name of ['trail', 'piste'] as const) {
      const t = idx[name].getTile(z, x, y);
      if (t && t.features.length) layers[name] = t;
    }
    if (!Object.keys(layers).length) continue;
    tiles.push({ z, x, y, data: fromGeojsonVt(layers, { version: 2, extent: 4096 }) });
    count++;
  }
  console.log(`z${z}: ${count} tessere`);
}

const metadata = {
  name: 'Sentieri OpenStreetMap',
  attribution: '© OpenStreetMap contributors (ODbL)',
  vector_layers: [
    { id: 'trail', minzoom: MIN_ZOOM, maxzoom: MAX_ZOOM, fields: { hw: 'String', sac: 'Number', mtb: 'Number', vis: 'String', ferrata: 'Number', vf: 'String', name: 'String', hk: 'String', net: 'String', long: 'String', mtbr: 'String', bike: 'String', skir: 'String' } },
    { id: 'piste', minzoom: MIN_ZOOM, maxzoom: MAX_ZOOM, fields: { type: 'String', diff: 'String', name: 'String', ref: 'String' } },
  ],
  source: src.split('/').pop(),
  built: new Date().toISOString().slice(0, 10),
};
// tileType 1 = MVT
writeFileSync(out, buildPmtiles(tiles, { bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata, tileType: 1 }));
console.log(`${tiles.length} tessere → ${out} ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
