/**
 * Itinerari di scialpinismo dei club alpini (https://github.com/skitourenguru/Routes, cartelle Austria, Switzerland e
 * France; NON Italy, licenza privata) in un archivio PMTiles (MVT), strato `track`. Le licenze di Austria/Alto Adige e
 * Francia sono CC BY-ND 4.0: i tratti si riproiettano e si tagliano in tessere (cambio di formato), senza unirli,
 * lisciarli o filtrarli. Le composizioni (itinerari = elenco di tratti) diventano attributi dei tratti.
 *
 *   npm run tiles:club -- data/raw/skitourenguru data/tiles/club-ski.pmtiles
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import proj4 from 'proj4';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const MIN_ZOOM = 9;
const MAX_ZOOM = 14;

/** Sistemi di riferimento dei file (definizioni EPSG con i parametri per WGS84). */
const ZONES = [
  { zone: 'at', file: 'Austria', code: 2, crs: '+proj=lcc +lat_1=49 +lat_2=46 +lat_0=47.5 +lon_0=13.3333333333333 +x_0=400000 +y_0=400000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232 +units=m' },
  { zone: 'ch', file: 'Switzerland', code: 1, crs: '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346 +units=m' },
  { zone: 'fr', file: 'France', code: 3, crs: '+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0 +units=m' },
] as const;

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error('uso: npm run tiles:club -- <cartella dei GeoJSON> <file.pmtiles>');
  process.exit(1);
}

type Props = Record<string, string | number | null>;
const read = (name: string) => (JSON.parse(readFileSync(`${dir}/${name}.geojson`, 'utf8')) as { features: { properties: Props; geometry: GeoJSON.LineString }[] }).features;

const features: GeoJSON.Feature<GeoJSON.LineString, Record<string, string | number>>[] = [];
const bounds: [number, number, number, number] = [180, 90, -180, -90];
for (const z of ZONES) {
  const bySegment = new Map<number, [number, string, number][]>();
  for (const { properties: p } of read(`${z.file}_Compositions`)) {
    const id = z.code * 100_000 + Number(p.id);
    const name = String(p.name ?? '').trim() || [p.start, p.stop].filter(Boolean).join(' → ') || 'Itinerario';
    for (const s of String(p.segments ?? '').split(',')) {
      const list = bySegment.get(Number(s)) ?? [];
      list.push([id, name, Math.round(Number(p.mdiff) || 0)]);
      bySegment.set(Number(s), list);
    }
  }
  let n = 0;
  for (const f of read(`${z.file}_Segments`)) {
    const routes = bySegment.get(Number(f.properties.id)) ?? [];
    const coordinates = f.geometry.coordinates.map(([x, y]) => proj4(z.crs, 'WGS84', [x, y]));
    for (const [x, y] of coordinates) {
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.max(bounds[3], y);
    }
    features.push({
      type: 'Feature',
      properties: { zone: z.zone, ski: Number(f.properties.ski ?? 1), r: ` ${routes.map((r) => r[0]).join(' ')} `, routes: JSON.stringify(routes) },
      geometry: { type: 'LineString', coordinates },
    });
    n++;
  }
  console.log(`${z.file}: ${n} tratti`);
}
console.log(`riquadro ${bounds.map((v) => v.toFixed(3)).join(', ')}`);

// Tolleranza 1 (un decimo di pixel o meno): la geometria resta quella del dato.
const index = new GeoJSONVT({ type: 'FeatureCollection', features }, { maxZoom: MAX_ZOOM, indexMaxZoom: 0, tolerance: 1, buffer: 64 });
const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
const tiles: PmTile[] = [];
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
  const n = 2 ** z;
  const keys = new Set<number>();
  for (const f of features) {
    const xs = f.geometry.coordinates.map((p) => p[0]);
    const ys = f.geometry.coordinates.map((p) => p[1]);
    for (let x = lon2x(Math.min(...xs), z); x <= lon2x(Math.max(...xs), z); x++) for (let y = lat2y(Math.max(...ys), z); y <= lat2y(Math.min(...ys), z); y++) keys.add(x * n + y);
  }
  let count = 0;
  for (const k of keys) {
    const x = Math.floor(k / n), y = k % n;
    const t = index.getTile(z, x, y);
    if (!t || !t.features.length) continue;
    tiles.push({ z, x, y, data: gzipSync(fromGeojsonVt({ track: t }, { version: 2, extent: 4096 })) });
    count++;
  }
  console.log(`z${z}: ${count} tessere`);
}

const metadata = {
  name: 'Itinerari di scialpinismo dei club alpini',
  attribution: '© ÖAV, DAV, AVS (CC BY-ND 4.0) · Petzl Foundation e Skitourenguru GmbH (CC BY-ND 4.0) · swisstopo/SAC',
  vector_layers: [{ id: 'track', minzoom: MIN_ZOOM, maxzoom: MAX_ZOOM, fields: { zone: 'String', ski: 'Number', r: 'String', routes: 'String' } }],
  source: 'https://github.com/skitourenguru/Routes',
  built: new Date().toISOString().slice(0, 10),
};
writeFileSync(out, buildPmtiles(tiles, { bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata, tileType: 1, tileCompression: 2 }));
console.log(`${tiles.length} tessere → ${out} ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
