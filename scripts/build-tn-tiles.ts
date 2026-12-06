/**
 * LiDAR PAT 0,5 m (fogli ESRI ASCII, EPSG:25832) → tessere Terrarium PNG 256 px in Web Mercator.
 * Uso: npm run tiles:tn -- [cartella fogli] [cartella uscita]
 * Prodotto: DTM (predefinito) o DSM First se la cartella dei fogli contiene "dsmfirst".
 * Le tessere restano fuori da Git (data/ è in .gitignore).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseEsriAscii, mosaic, downsampleQuad } from '../src/dem/ascii';
import { sampleBilinear } from '../src/dem/grid';
import { tileBounds3857, m3857ToLngLat, HALF } from '../src/lib/mercator';
import { utmLattice } from '../src/lib/lattice';
import { utm32To3857 } from '../src/lib/proj';
import { encodeTerrarium } from '../src/lib/terrarium';
import { encodePngRgba } from './lib/png';

const SRC = process.argv[2] ?? 'data/raw/tn-lidar-2014-dtm-05';
const OUT = process.argv[3] ?? 'data/tiles/tn-dtm-05';
const N = 256;
// z18 ≈ 0,41 m/px a 46,5° N, il primo livello più fine del passo 0,5 m; MAXZ=17 per le aree grandi.
const MAXZ = Number(process.env.MAXZ ?? 18);
const MINZ = 12;
const DSM = /dsmfirst/i.test(SRC);
const PRODUCT = DSM
  ? { label: 'Trentino LiDAR DSM First 0,5 m', source: 'Provincia Autonoma di Trento - Servizio Geologico, LiDAR 2014 DSM First 0,5 m (voli 2013–2015, 2018)' }
  : { label: 'Trentino LiDAR DTM 0,5 m', source: 'Provincia Autonoma di Trento - Servizio Geologico, LiDAR 2014 DTM 0,5 m (voli 2013–2015, 2018)' };

const t0 = Date.now();
const files = readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.asc')).sort();
if (!files.length) throw new Error(`nessun .asc in ${SRC}`);
const sheets = files.map((f) => parseEsriAscii(readFileSync(join(SRC, f), 'latin1')));
const g = mosaic(sheets.map((s) => s.grid));
let valid = 0;
let lo = Infinity;
let hi = -Infinity;
for (const v of g.data)
  if (Number.isFinite(v)) {
    valid++;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
console.log(`${files.length} fogli → ${g.width}×${g.height} @ ${g.resX} m, validi ${((100 * valid) / g.data.length).toFixed(1)}%, quote ${lo.toFixed(1)}–${hi.toFixed(1)} m (${Date.now() - t0} ms)`);

// Estensione in EPSG:3857 (dagli spigoli e dai punti medi dei lati UTM)
const E0 = g.originX, E1 = g.originX + g.width * g.resX, N1 = g.originY, N0 = g.originY - g.height * g.resY;
const pts = [[E0, N0], [E1, N0], [E0, N1], [E1, N1], [(E0 + E1) / 2, N0], [(E0 + E1) / 2, N1], [E0, (N0 + N1) / 2], [E1, (N0 + N1) / 2]].map(([e, n]) => utm32To3857(e, n));
const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
const tileOf = (z: number, x: number, y: number): [number, number] => {
  const size = (2 * HALF) / 2 ** z;
  return [Math.floor((x + HALF) / size), Math.floor((HALF - y) / size)];
};

const tiles = new Map<string, Float32Array>(); // z/x/y → quote
const index: Record<number, string[]> = {};
const rgba = new Uint8ClampedArray(N * N * 4);
function write(z: number, x: number, y: number, elev: Float32Array): void {
  encodeTerrarium(elev, rgba);
  for (let i = 0; i < elev.length; i++) if (!Number.isFinite(elev[i])) rgba[i * 4 + 3] = 0;
  mkdirSync(join(OUT, `${z}`, `${x}`), { recursive: true });
  writeFileSync(join(OUT, `${z}`, `${x}`, `${y}.png`), encodePngRgba(rgba, N, N));
  (index[z] ??= []).push(`${x}/${y}`);
}

// z18: campionamento bilineare dalla griglia UTM
const [x0, y0] = tileOf(MAXZ, minX, maxY);
const [x1, y1] = tileOf(MAXZ, maxX, minY);
for (let x = x0; x <= x1; x++)
  for (let y = y0; y <= y1; y++) {
    const proj = utmLattice(tileBounds3857(MAXZ, x, y), N);
    const elev = new Float32Array(N * N);
    let k = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [e, n] = proj(i, j);
        const v = sampleBilinear(g, e, n);
        elev[j * N + i] = v;
        if (Number.isFinite(v)) k++;
      }
    if (!k) continue;
    tiles.set(`${MAXZ}/${x}/${y}`, elev);
    write(MAXZ, x, y, elev);
  }
console.log(`z${MAXZ}: ${index[MAXZ]?.length ?? 0} tessere (${Date.now() - t0} ms)`);

// Livelli inferiori: media 2×2 dei figli
for (let z = MAXZ - 1; z >= MINZ; z--) {
  const parents = new Set<string>();
  for (const key of index[z + 1] ?? []) {
    const [x, y] = key.split('/').map(Number);
    parents.add(`${x >> 1}/${y >> 1}`);
  }
  for (const key of parents) {
    const [x, y] = key.split('/').map(Number);
    const kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => tiles.get(`${z + 1}/${2 * x + dx}/${2 * y + dy}`) ?? null);
    const elev = downsampleQuad(kids, N);
    tiles.set(`${z}/${x}/${y}`, elev);
    write(z, x, y, elev);
  }
  for (const k of [...tiles.keys()]) if (k.startsWith(`${z + 1}/`)) tiles.delete(k);
  console.log(`z${z}: ${index[z].length} tessere`);
}

const [w, s] = m3857ToLngLat(minX, minY);
const [e, n] = m3857ToLngLat(maxX, maxY);
const meta = {
  id: basename(OUT),
  label: PRODUCT.label,
  resolutionM: g.resX,
  bounds: [w, s, e, n].map((v) => +v.toFixed(6)),
  utmExtent: { minE: E0, maxE: E1, minN: N0, maxN: N1 },
  minzoom: MINZ,
  maxzoom: MAXZ,
  tileSize: N,
  encoding: 'terrarium',
  nodata: 'alpha 0',
  sheets: files,
  validPercent: +((100 * valid) / g.data.length).toFixed(2),
  elevationRangeM: [+lo.toFixed(2), +hi.toFixed(2)],
  source: PRODUCT.source,
  license: 'CC BY 4.0',
  crsAssumed: 'EPSG:25832 (ETRF2000), quote ortometriche ITALGEO 2005',
  generated: new Date().toISOString(),
  index,
};
writeFileSync(join(OUT, 'metadata.json'), JSON.stringify(meta));
console.log(`fatto in ${((Date.now() - t0) / 1000).toFixed(1)} s → ${OUT}`);
