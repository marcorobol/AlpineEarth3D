/**
 * Scarica i fogli LiDAR PAT DSM First (ESRI ASCII 500 × 500 m, CC BY 4.0) delle zone in
 * src/config/demArchives.ts. I fogli finiscono in una cache comune e, per zona, in una cartella di
 * collegamenti fisici da passare a `npm run tiles:tn`. Download autorizzato dall'utente il 2026-12-06
 * (DSM) e il 2026-12-07 (DTM, `--dtm`: terreno nudo delle stesse zone per "Alta definizione").
 *
 *   npm run tiles:fetch -- [--dtm] [id zona ...]
 */
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lngLatTo3857 } from '../src/lib/mercator';
import { m3857ToUtm32 } from '../src/lib/proj';
import { TN_DSM_ZONES, zoneArchiveIds } from '../src/config/demArchives';

/** Lato dei fogli LiDAR PAT (m) e nome del foglio DSM First con spigolo (E, N) in metri. */
const SHEET_M = 500;
const DTM = process.argv.includes('--dtm');
const sheetName = (e: number, n: number): string => `5h${e / 100}${n / 100}_${DTM ? 'DTM' : 'DSMFirst'}.asc`;

const BASE = `https://siatservices.provincia.tn.it/stemdata/2014_lidar_${DTM ? 'dtm' : 'dsmfirst'}_asc/`;
const CACHE = DTM ? 'data/raw/tn-lidar-2014-dtm-05' : 'data/raw/tn-lidar-2014-dsmfirst-05';
const CONCURRENCY = 3;

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const zones = wanted.length ? TN_DSM_ZONES.filter((z) => wanted.includes(z.id)) : TN_DSM_ZONES;
mkdirSync(CACHE, { recursive: true });

/** Fogli della zona per colonne (est crescente): ogni colonna è un elenco di nomi. */
function sheetColumns(bbox: [number, number, number, number]): string[][] {
  const [w, s, e, n] = bbox;
  const corners = [[w, s], [w, n], [e, s], [e, n]].map(([lng, lat]) => m3857ToUtm32(...lngLatTo3857(lng, lat)));
  const e0 = Math.floor(Math.min(...corners.map((c) => c[0])) / SHEET_M) * SHEET_M;
  const e1 = Math.ceil(Math.max(...corners.map((c) => c[0])) / SHEET_M) * SHEET_M;
  const n0 = Math.floor(Math.min(...corners.map((c) => c[1])) / SHEET_M) * SHEET_M;
  const n1 = Math.ceil(Math.max(...corners.map((c) => c[1])) / SHEET_M) * SHEET_M;
  const cols: string[][] = [];
  for (let x = e0; x < e1; x += SHEET_M) {
    const col: string[] = [];
    for (let y = n0; y < n1; y += SHEET_M) col.push(sheetName(x, y));
    cols.push(col);
  }
  return cols;
}

const missingFile = join(CACHE, 'missing.txt');
const missing = new Set(existsSync(missingFile) ? readFileSync(missingFile, 'utf8').split('\n').filter(Boolean) : []);
let bytes = 0;

async function fetchSheet(name: string): Promise<boolean> {
  const dest = join(CACHE, name);
  if (existsSync(dest)) return true;
  if (missing.has(name)) return false;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(BASE + name);
      if (res.status === 404) {
        missing.add(name);
        return false;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(`${dest}.part`, buf);
      renameSync(`${dest}.part`, dest);
      bytes += buf.length;
      return true;
    } catch (e) {
      if (attempt >= 3) throw new Error(`${name}: ${e}`, { cause: e });
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

for (const zone of zones) {
  const cols = sheetColumns(zone.bbox);
  const names = cols.flat();
  const t0 = Date.now();
  let next = 0;
  let found = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < names.length) if (await fetchSheet(names[next++])) found++;
    }),
  );
  writeFileSync(missingFile, [...missing].sort().join('\n') + '\n');
  // Una cartella per archivio, con fasce est-ovest e una colonna di fogli in comune tra fasce vicine
  // (niente fessure al confine). Il nome contiene "dsmfirst" (o "dtm"): build-tn-tiles riconosce il prodotto.
  const ids = zoneArchiveIds(zone);
  const per = Math.ceil(cols.length / ids.length);
  ids.forEach((id, i) => {
    const dir = `data/raw/${id.replace('tn-dsm-', DTM ? 'tn-dtm-' : 'tn-dsmfirst-')}`;
    mkdirSync(dir, { recursive: true });
    const present = new Set(readdirSync(dir));
    const part = cols.slice(i * per, Math.min(cols.length, (i + 1) * per + 1)).flat();
    for (const n of part) if (existsSync(join(CACHE, n)) && !present.has(n)) linkSync(join(CACHE, n), join(dir, n));
    console.log(`  ${id}: ${part.filter((n) => existsSync(join(CACHE, n))).length} fogli → ${dir}`);
  });
  console.log(`${zone.id}: ${found}/${names.length} fogli (${names.length - found} fuori copertura) (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
console.log(`scaricati ${(bytes / 1048576).toFixed(0)} MiB`);
