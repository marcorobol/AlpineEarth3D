/**
 * DSM First LiDAR PAT 2014/2018 di tutto il Trentino → tessere Terrarium z12–z16 (~1,6 m/px).
 * Download autorizzato dall'utente il 2026-12-06 (indice ufficiale: 25.201 fogli, 194 GB). Con `--dtm` lo stesso per il
 * DTM (terreno nudo), autorizzato il 2026-12-08: cartella `2014_lidar_dtm_asc`, fogli `…_DTM.asc`.
 *
 * Lavora a blocchi = tessere z12 (~7 × 7 km): scarica i fogli che toccano il blocco, calcola z16 come
 * media delle celle 0,5 m sotto ogni pixel (niente campionamento puntuale, che darebbe aliasing su
 * alberi e tetti), poi z15–z12 con media 2×2 dentro il blocco, quindi ogni tessera è completa.
 * Un foglio viene cancellato dopo l'ultimo blocco che lo usa (in disco pochi GB alla volta).
 * Riprende da dove si era fermato (marcatori in <uscita>/.done/).
 *
 *   npm run tiles:region -- [--dtm] [cartella uscita] [numero massimo di blocchi]
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { downsampleQuad, mosaic, parseEsriAscii } from '../src/dem/ascii';
import type { Grid } from '../src/dem/grid';
import { utmLattice } from '../src/lib/lattice';
import { HALF, m3857ToLngLat, tileBounds3857 } from '../src/lib/mercator';
import { utm32To3857 } from '../src/lib/proj';
import { encodeTerrarium } from '../src/lib/terrarium';
import { encodePngRgba } from './lib/png';

const DTM = process.argv.includes('--dtm');
const args = process.argv.slice(2).filter((a) => a !== '--dtm');
const PRODUCT = DTM ? 'dtm' : 'dsmfirst';
const SHEET_RE = DTM ? /5h\d{9}_DTM\.asc/g : /5h\d{9}_DSMFirst\.asc/g;
const BASE = `https://siatservices.provincia.tn.it/stemdata/2014_lidar_${PRODUCT}_asc/`;
const INDEX = `data/raw/tn-${PRODUCT}-index.txt`;
const CACHE = `data/raw/tn-${PRODUCT}-region-cache`;
const OUT = args[0] ?? (DTM ? 'data/tiles/tn-dtm-region' : 'data/tiles/tn-dsm-region');
const MAX_BLOCKS = Number(args[1] ?? Infinity);
const BLOCK_Z = 12;
const MAXZ = 16;
const N = 256;
const SHEET = 500;
const CONCURRENCY = 4;
/** Lato della finestra di media (celle 0,5 m) per pixel z16: ~1,6 m / 0,5 m ≈ 3. */
const WINDOW = 3;

// --- Indice dei fogli (dall'elenco ufficiale della cartella) ---
async function loadIndex(): Promise<string[]> {
  if (!existsSync(INDEX)) {
    const html = await (await fetch(BASE)).text();
    const names = [...new Set(html.match(SHEET_RE) ?? [])].sort();
    mkdirSync('data/raw', { recursive: true });
    writeFileSync(INDEX, names.join('\n') + '\n');
  }
  return readFileSync(INDEX, 'utf8').split('\n').filter(Boolean);
}
const sheetLL = (name: string): [number, number] => [Number(name.slice(2, 6)) * 100, Number(name.slice(6, 11)) * 100];

const tileOf = (z: number, x: number, y: number): [number, number] => {
  const size = (2 * HALF) / 2 ** z;
  return [Math.floor((x + HALF) / size), Math.floor((HALF - y) / size)];
};

// --- Blocchi z12 e fogli che li toccano (margine 5 m per la finestra di media al bordo) ---
const names = await loadIndex();
const blocks = new Map<string, Set<string>>();
for (const name of names) {
  const [e, n] = sheetLL(name);
  const corners = [[e - 5, n - 5], [e + SHEET + 5, n - 5], [e - 5, n + SHEET + 5], [e + SHEET + 5, n + SHEET + 5]].map(([a, b]) => tileOf(BLOCK_Z, ...utm32To3857(a, b)));
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const k = `${x}/${y}`;
      if (!blocks.has(k)) blocks.set(k, new Set());
      blocks.get(k)!.add(name);
    }
}
// Ordine per righe: un foglio resta in cache al più per una riga di blocchi.
const order = [...blocks.keys()].sort((a, b) => {
  const [ax, ay] = a.split('/').map(Number);
  const [bx, by] = b.split('/').map(Number);
  return ay - by || ax - bx;
});
const lastUse = new Map<string, number>();
order.forEach((k, i) => blocks.get(k)!.forEach((s) => lastUse.set(s, i)));
console.log(`${names.length} fogli, ${order.length} blocchi z${BLOCK_Z}`);

// --- Download ---
let downloaded = 0;
async function fetchSheet(name: string): Promise<void> {
  const dest = join(CACHE, name);
  if (existsSync(dest)) return;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(BASE + name);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(`${dest}.part`, buf);
      renameSync(`${dest}.part`, dest);
      downloaded += buf.length;
      return;
    } catch (e) {
      if (attempt >= 4) throw new Error(`${name}: ${e}`, { cause: e });
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
}
async function fetchAll(list: string[]): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (next < list.length) await fetchSheet(list[next++]); }));
}

// --- Campionamento: media della finestra WINDOW×WINDOW attorno alla cella sotto il centro del pixel ---
function sampleMean(g: Grid, e: number, n: number): number {
  const cx = Math.floor((e - g.originX) / g.resX);
  const cy = Math.floor((g.originY - n) / g.resY);
  const r = (WINDOW - 1) >> 1;
  let s = 0;
  let c = 0;
  for (let y = cy - r; y <= cy + r; y++) {
    if (y < 0 || y >= g.height) continue;
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || x >= g.width) continue;
      const v = g.data[y * g.width + x];
      if (Number.isFinite(v) && v > -1000) {
        s += v;
        c++;
      }
    }
  }
  return c ? s / c : NaN;
}

const rgba = new Uint8ClampedArray(N * N * 4);
function write(z: number, x: number, y: number, elev: Float32Array): number {
  encodeTerrarium(elev, rgba);
  for (let i = 0; i < elev.length; i++) if (!Number.isFinite(elev[i])) rgba[i * 4 + 3] = 0;
  mkdirSync(join(OUT, `${z}`, `${x}`), { recursive: true });
  const png = encodePngRgba(rgba, N, N);
  writeFileSync(join(OUT, `${z}`, `${x}`, `${y}.png`), png);
  return png.length;
}

mkdirSync(CACHE, { recursive: true });
mkdirSync(join(OUT, '.done'), { recursive: true });
const t0 = Date.now();
let processed = 0;
for (let i = 0; i < order.length && processed < MAX_BLOCKS; i++) {
  const key = order[i];
  const marker = join(OUT, '.done', key.replace('/', '_') + '.json');
  const sheets = [...blocks.get(key)!];
  const cleanup = () => {
    for (const s of sheets) if (lastUse.get(s) === i && existsSync(join(CACHE, s))) rmSync(join(CACHE, s));
  };
  if (existsSync(marker)) {
    cleanup();
    continue;
  }
  const tb = Date.now();
  await fetchAll(sheets);
  const td = Date.now();
  const g = mosaic(sheets.map((s) => parseEsriAscii(readFileSync(join(CACHE, s), 'latin1')).grid));
  const [bx, by] = key.split('/').map(Number);
  const f = 2 ** (MAXZ - BLOCK_Z);
  const tiles = new Map<string, Float32Array>();
  let bytes = 0;
  const count: Record<number, number> = {};
  for (let x = bx * f; x < (bx + 1) * f; x++)
    for (let y = by * f; y < (by + 1) * f; y++) {
      const proj = utmLattice(tileBounds3857(MAXZ, x, y), N);
      const elev = new Float32Array(N * N);
      let k = 0;
      for (let j = 0; j < N; j++)
        for (let ii = 0; ii < N; ii++) {
          const [e, n] = proj(ii, j);
          const v = sampleMean(g, e, n);
          elev[j * N + ii] = v;
          if (Number.isFinite(v)) k++;
        }
      if (!k) continue;
      tiles.set(`${MAXZ}/${x}/${y}`, elev);
      bytes += write(MAXZ, x, y, elev);
      count[MAXZ] = (count[MAXZ] ?? 0) + 1;
    }
  for (let z = MAXZ - 1; z >= BLOCK_Z; z--) {
    const parents = new Set<string>();
    for (const k of tiles.keys()) {
      const [zz, x, y] = k.split('/').map(Number);
      if (zz === z + 1) parents.add(`${x >> 1}/${y >> 1}`);
    }
    for (const p of parents) {
      const [x, y] = p.split('/').map(Number);
      const kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => tiles.get(`${z + 1}/${2 * x + dx}/${2 * y + dy}`) ?? null);
      const elev = downsampleQuad(kids, N);
      tiles.set(`${z}/${x}/${y}`, elev);
      bytes += write(z, x, y, elev);
      count[z] = (count[z] ?? 0) + 1;
    }
    for (const k of [...tiles.keys()]) if (k.startsWith(`${z + 1}/`)) tiles.delete(k);
  }
  writeFileSync(marker, JSON.stringify({ block: key, sheets: sheets.length, tiles: count, bytes }));
  cleanup();
  processed++;
  const elapsed = (Date.now() - t0) / 1000;
  console.log(
    `${i + 1}/${order.length} blocco ${key}: ${sheets.length} fogli, ${count[MAXZ] ?? 0} tessere z${MAXZ}, ${(bytes / 1048576).toFixed(1)} MiB ` +
      `(download ${((td - tb) / 1000).toFixed(0)} s, calcolo ${((Date.now() - td) / 1000).toFixed(0)} s) — totale ${(downloaded / 1e9).toFixed(1)} GB in ${(elapsed / 60).toFixed(0)} min`,
  );
}

// Metadati dell'insieme (per l'impacchettamento).
const done = order.filter((k) => existsSync(join(OUT, '.done', k.replace('/', '_') + '.json')));
const ext = done.map((k) => k.split('/').map(Number)).reduce(
  (a, [x, y]) => {
    const b = tileBounds3857(BLOCK_Z, x, y);
    return [Math.min(a[0], b.minX), Math.min(a[1], b.minY), Math.max(a[2], b.maxX), Math.max(a[3], b.maxY)];
  },
  [Infinity, Infinity, -Infinity, -Infinity],
);
if (done.length) {
  const [w, s] = m3857ToLngLat(ext[0], ext[1]);
  const [e, n] = m3857ToLngLat(ext[2], ext[3]);
  writeFileSync(
    join(OUT, 'metadata.json'),
    JSON.stringify({ id: 'tn-dsm-region', label: 'Trentino LiDAR DSM First (z16)', resolutionM: 0.5, bounds: [w, s, e, n], minzoom: BLOCK_Z, maxzoom: MAXZ, tileSize: N, encoding: 'terrarium', nodata: 'alpha 0', blocks: done.length, source: 'Provincia Autonoma di Trento - Servizio Geologico, LiDAR 2014 DSM First 0,5 m (voli 2013–2015, 2018)', license: 'CC BY 4.0', generated: new Date().toISOString() }, null, 1),
  );
}
console.log(`fatto: ${done.length}/${order.length} blocchi; scaricati ${(downloaded / 1e9).toFixed(1)} GB; cache ${existsSync(CACHE) ? 'presente' : 'vuota'}`);
