/**
 * Impacchetta una cartella di tessere DEM (scripts/build-tn-tiles.ts: `<z>/<x>/<y>.png` + metadata.json)
 * in un unico archivio PMTiles v3, da caricare su uno storage statico (Cloudflare R2) e leggere dal
 * browser con richieste HTTP Range.
 *
 *   npm run tiles:pack -- data/tiles/tn-dsm-05 data/tiles/tn-dsm-05.pmtiles
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error('uso: npm run tiles:pack -- <cartella tessere> <file.pmtiles>');
  process.exit(1);
}

const meta = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8')) as Record<string, unknown> & {
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
};
const isInt = (s: string) => /^\d+$/.test(s);
const tiles: PmTile[] = [];
for (const z of readdirSync(dir).filter(isInt))
  for (const x of readdirSync(join(dir, z)).filter(isInt))
    for (const f of readdirSync(join(dir, z, x)).filter((n) => /^\d+\.png$/.test(n)))
      tiles.push({ z: +z, x: +x, y: parseInt(f, 10), data: readFileSync(join(dir, z, x, f)) });

// L'indice delle tessere serve solo alle cartelle locali: nell'archivio la directory PMTiles lo sostituisce.
const metadata: Record<string, unknown> = { ...meta };
delete metadata.index;
const buf = buildPmtiles(tiles, { bounds: meta.bounds, minZoom: meta.minzoom, maxZoom: meta.maxzoom, metadata });
writeFileSync(out, buf);
const mb = (n: number) => (n / 1048576).toFixed(1);
const srcBytes = tiles.reduce((n, t) => n + t.data.length, 0);
console.log(`${tiles.length} tessere (${mb(srcBytes)} MiB) → ${out} ${mb(statSync(out).size)} MiB`);
