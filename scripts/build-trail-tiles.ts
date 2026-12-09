/**
 * Tessere vettoriali dei sentieri da GeoJSON a righe (scripts/osm/extract_trails.py) a un archivio PMTiles (MVT).
 * Due strati: `trail` (sentieri, forestali e tratti di percorsi numerati) e `piste` (piste e scialpinismo).
 * Ai livelli bassi (MIN_ZOOM…DETAIL_ZOOM-1) solo i tratti di percorsi numerati, le ferrate e le piste, per tenere
 * leggere le tessere della vista d'insieme; dal DETAIL_ZOOM tutto.
 *
 *   npm run tiles:trails -- data/work/trails.geojsonl data/tiles/osm-trails.pmtiles
 */
import { createReadStream, createWriteStream, mkdirSync, readdirSync, rmSync, statSync, writeFileSync, type WriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const MIN_ZOOM = 9;
const DETAIL_ZOOM = 12;
// z13 e non z14: le Alpi a z14 fanno 356 MiB (gzip), oltre i 300 MiB di un caricamento con wrangler; MapLibre
// ingrandisce le z13 (griglia ~0,8 m a 46° N, semplificazione ~2,5 m), invisibile per dei sentieri.
const MAX_ZOOM = 13;
/**
 * Si lavora a blocchi (tessere z8): ogni linea va nei blocchi che il suo riquadro tocca, poi un indice GeoJSONVT
 * per blocco, solo per le tessere dentro il blocco. Così la memoria dipende dal blocco più denso e non dall'area
 * intera (tutte le Alpi non stanno in un solo indice). Margine: le linee appena fuori dal blocco servono al bordo
 * (buffer) delle tessere sul confine.
 */
const BLOCK_ZOOM = 8;
const BLOCK_MARGIN = 0.02;

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('uso: npm run tiles:trails -- <trails.geojsonl> <file.pmtiles>');
  process.exit(1);
}

type Feature = GeoJSON.Feature<GeoJSON.LineString, Record<string, string | number>>;
const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z);
};
const bbox = (f: Feature) => {
  let w = 180, s = 90, e = -180, n = -90;
  for (const [x, y] of f.geometry.coordinates) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return [w, s, e, n] as const;
};

// 1) Smistamento nei blocchi, su file temporanei accanto all'uscita.
const tmp = `${out}.blocks`;
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const streams = new Map<string, WriteStream>();
const bounds: [number, number, number, number] = [180, 90, -180, -90];
const counts = { trail: 0, piste: 0 };
for await (const line of createInterface({ input: createReadStream(src) })) {
  if (!line) continue;
  const f = JSON.parse(line) as Feature;
  counts[f.properties.layer as 'trail' | 'piste']++;
  const [w, s, e, n] = bbox(f);
  bounds[0] = Math.min(bounds[0], w); bounds[1] = Math.min(bounds[1], s);
  bounds[2] = Math.max(bounds[2], e); bounds[3] = Math.max(bounds[3], n);
  for (let x = lon2x(w - BLOCK_MARGIN, BLOCK_ZOOM); x <= lon2x(e + BLOCK_MARGIN, BLOCK_ZOOM); x++) {
    for (let y = lat2y(n + BLOCK_MARGIN, BLOCK_ZOOM); y <= lat2y(s - BLOCK_MARGIN, BLOCK_ZOOM); y++) {
      const key = `${x}_${y}`;
      let st = streams.get(key);
      if (!st) streams.set(key, (st = createWriteStream(join(tmp, `${key}.geojsonl`))));
      if (!st.write(line + '\n')) await new Promise((r) => st!.once('drain', () => r(undefined)));
    }
  }
}
await Promise.all([...streams.values()].map((st) => new Promise<void>((r) => st.end(() => r()))));
console.log(`sentieri ${counts.trail}, piste ${counts.piste}; ${streams.size} blocchi z${BLOCK_ZOOM}; riquadro ${bounds.map((v) => v.toFixed(3)).join(', ')}`);

/** Visibile anche nella vista d'insieme: percorso numerato, ferrata o itinerario. */
const overview = (f: Feature) => Boolean(f.properties.hk || f.properties.mtbr || f.properties.ferrata || f.properties.skir);
const collection = (fs: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: fs });
const opts = { maxZoom: MAX_ZOOM, indexMaxZoom: 0, tolerance: 3, buffer: 64 };

// 2) Tessere blocco per blocco.
const tiles: PmTile[] = [];
const perZoom = new Array<number>(MAX_ZOOM + 1).fill(0);
const bytesPerZoom = new Array<number>(MAX_ZOOM + 1).fill(0);
for (const file of readdirSync(tmp).sort()) {
  const [bx, by] = file.replace('.geojsonl', '').split('_').map(Number);
  const all: Record<'trail' | 'piste', Feature[]> = { trail: [], piste: [] };
  for await (const line of createInterface({ input: createReadStream(join(tmp, file)) })) {
    if (!line) continue;
    const f = JSON.parse(line) as Feature;
    const layer = f.properties.layer as 'trail' | 'piste';
    delete f.properties.layer;
    // Più percorsi sullo stesso tratto: "601;627" → "601 · 627", pronto per l'etichetta (anche MTB, bici, scialpinismo).
    for (const k of ['hk', 'mtbr', 'bike', 'skir']) if (typeof f.properties[k] === 'string') f.properties[k] = (f.properties[k] as string).replaceAll(';', ' · ');
    all[layer].push(f);
  }
  const low = all.trail.filter(overview);
  const index = {
    low: { trail: new GeoJSONVT(collection(low), opts), piste: new GeoJSONVT(collection(all.piste), opts) },
    high: { trail: new GeoJSONVT(collection(all.trail), opts), piste: new GeoJSONVT(collection(all.piste), opts) },
  };
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    // Tessere toccate dal riquadro di ogni linea (sovrastima: le vuote vengono scartate), solo dentro il blocco.
    const d = 2 ** (z - BLOCK_ZOOM);
    const n = 2 ** z;
    const keys = new Set<number>();
    for (const f of [...(z < DETAIL_ZOOM ? low : all.trail), ...all.piste]) {
      const [w, s, e, no] = bbox(f);
      const x0 = Math.max(bx * d, lon2x(w, z)), x1 = Math.min(bx * d + d - 1, lon2x(e, z));
      const y0 = Math.max(by * d, lat2y(no, z)), y1 = Math.min(by * d + d - 1, lat2y(s, z));
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.add(x * n + y);
    }
    const idx = z < DETAIL_ZOOM ? index.low : index.high;
    for (const k of keys) {
      const x = Math.floor(k / n), y = k % n;
      const layers: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {};
      for (const name of ['trail', 'piste'] as const) {
        const t = idx[name].getTile(z, x, y);
        if (t && t.features.length) layers[name] = t;
      }
      if (!Object.keys(layers).length) continue;
      const data = gzipSync(fromGeojsonVt(layers, { version: 2, extent: 4096 }));
      tiles.push({ z, x, y, data });
      perZoom[z]++;
      bytesPerZoom[z] += data.length;
    }
  }
  console.log(`blocco ${bx}/${by}: ${all.trail.length + all.piste.length} linee, ${tiles.length} tessere finora`);
}
rmSync(tmp, { recursive: true, force: true });
for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) console.log(`z${z}: ${perZoom[z]} tessere, ${(bytesPerZoom[z] / 1048576).toFixed(1)} MiB`);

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
// tileType 1 = MVT, tessere gzip
writeFileSync(out, buildPmtiles(tiles, { bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata, tileType: 1, tileCompression: 2 }));
console.log(`${tiles.length} tessere → ${out} ${(statSync(out).size / 1048576).toFixed(1)} MiB`);
