/**
 * Impacchetta le tessere z12–z16 del Trentino (scripts/build-tn-region.ts, poi scripts/dem/compact_tiles.py per il
 * formato compatto) in archivi PMTiles sotto il limite di wrangler (315 MB per file), raggruppando blocchi z12 interi
 * per colonne, e scrive src/config/tnDsmRegion.ts o tnDtmRegion.ts con identificativi e confini (letti da app e Worker).
 *
 *   npm run tiles:region:pack -- [--dtm] [cartella tessere] [cartella archivi]
 *
 * Le tessere sono .webp se la cartella ne contiene (formato compatto, quote a 10 cm), altrimenti .png. Archivi
 * `tn-dsm-c16-NN` / `tn-dtm-c16-NN` (compatti) o `tn-dsm-z16-NN` (PNG, prima versione).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { m3857ToLngLat, tileBounds3857 } from '../src/lib/mercator';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const DTM = process.argv.includes('--dtm');
const args = process.argv.slice(2).filter((a) => a !== '--dtm');
const PRODUCT = DTM ? 'dtm' : 'dsm';
const DIR = args[0] ?? `data/tiles/tn-${PRODUCT}-region-c`;
const OUT = args[1] ?? 'data/tiles';
const LIMIT = 290 * 1048576;
const BLOCK_Z = 12;
const MAXZ = 16;

interface Done {
  block: string;
  bytes: number;
}
const xy = (k: string) => k.split('/').map(Number) as [number, number];
const z16 = join(DIR, '16');
const firstCol = readdirSync(z16)[0];
const EXT = readdirSync(join(z16, firstCol)).some((f) => f.endsWith('.webp')) ? 'webp' : 'png';
const PREFIX = `tn-${PRODUCT}-${EXT === 'webp' ? 'c16' : 'z16'}-`;

/** Byte per blocco z12, misurati sui file (z12–z16). */
const blockBytes = new Map<string, number>();
for (let z = BLOCK_Z; z <= MAXZ; z++) {
  if (!existsSync(join(DIR, `${z}`))) continue;
  for (const xs of readdirSync(join(DIR, `${z}`))) {
    const x = Number(xs);
    for (const f of readdirSync(join(DIR, `${z}`, xs))) {
      if (!f.endsWith(`.${EXT}`)) continue;
      const y = Number(f.slice(0, -EXT.length - 1));
      const key = `${x >> (z - BLOCK_Z)}/${y >> (z - BLOCK_Z)}`;
      blockBytes.set(key, (blockBytes.get(key) ?? 0) + statSync(join(DIR, `${z}`, xs, f)).size);
    }
  }
}
const done: Done[] = [...blockBytes].map(([block, bytes]) => ({ block, bytes }));
done.sort((a, b) => xy(a.block)[0] - xy(b.block)[0] || xy(a.block)[1] - xy(b.block)[1]);

// Gruppi contigui per colonne fino al limite (archivio + directory restano sotto ~300 MiB).
const groups: Done[][] = [];
let cur: Done[] = [];
let size = 0;
for (const d of done) {
  if (!d.bytes) continue;
  if (cur.length && size + d.bytes > LIMIT) {
    groups.push(cur);
    cur = [];
    size = 0;
  }
  cur.push(d);
  size += d.bytes;
}
if (cur.length) groups.push(cur);

const meta = JSON.parse(readFileSync(join(DIR, 'metadata.json'), 'utf8')) as Record<string, unknown>;
const entries: { id: string; bbox: [number, number, number, number]; blocks: string[] }[] = [];
groups.forEach((g, gi) => {
  const id = `${PREFIX}${String(gi + 1).padStart(2, '0')}`;
  const tiles: PmTile[] = [];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { block } of g) {
    const [bx, by] = xy(block);
    const b = tileBounds3857(BLOCK_Z, bx, by);
    [minX, minY, maxX, maxY] = [Math.min(minX, b.minX), Math.min(minY, b.minY), Math.max(maxX, b.maxX), Math.max(maxY, b.maxY)];
    for (let z = BLOCK_Z; z <= MAXZ; z++) {
      const f = 2 ** (z - BLOCK_Z);
      for (let x = bx * f; x < (bx + 1) * f; x++) {
        const col = join(DIR, `${z}`, `${x}`);
        if (!existsSync(col)) continue;
        for (let y = by * f; y < (by + 1) * f; y++) {
          const file = join(col, `${y}.${EXT}`);
          if (existsSync(file)) tiles.push({ z, x, y, data: readFileSync(file) });
        }
      }
    }
  }
  const [w, s] = m3857ToLngLat(minX, minY);
  const [e, n] = m3857ToLngLat(maxX, maxY);
  const bbox = [w, s, e, n].map((v) => +v.toFixed(5)) as [number, number, number, number];
  const buf = buildPmtiles(tiles, { bounds: bbox, minZoom: BLOCK_Z, maxZoom: MAXZ, tileType: EXT === 'webp' ? 4 : 2, metadata: { ...meta, id, bounds: bbox, blocks: g.map((d) => d.block) } });
  if (buf.length > 315e6) throw new Error(`${id}: ${buf.length} byte, oltre il limite di wrangler`);
  writeFileSync(join(OUT, `${id}.pmtiles`), buf);
  entries.push({ id, bbox, blocks: g.map((d) => d.block) });
  console.log(`${id}: ${g.length} blocchi, ${tiles.length} tessere, ${(buf.length / 1048576).toFixed(1)} MiB`);
});

const CONFIG = DTM ? 'src/config/tnDtmRegion.ts' : 'src/config/tnDsmRegion.ts';
const NAME = DTM ? 'TN_DTM_REGION' : 'TN_DSM_REGION';
writeFileSync(
  CONFIG,
  `/**\n * Archivi ${DTM ? 'DTM' : 'DSM'} Trentino z16 (tutta la provincia), generati da scripts/pack-tn-region.ts il ${new Date().toISOString().slice(0, 10)}.\n * Non modificare a mano: rigenerare con \`npm run tiles:region:pack${DTM ? ' -- --dtm' : ''}\`.\n * Tessere ${EXT === 'webp' ? 'WebP senza perdita, quote arrotondate a 10 cm' : 'PNG'}. \`blocks\`: tessere z12 contenute (l'app chiede all'archivio solo le tessere dei suoi blocchi).\n */\nexport const ${NAME}: { id: string; bbox: [number, number, number, number]; blocks: string[]; format: 'png' | 'webp' }[] = [\n${entries.map((a) => `  { id: '${a.id}', bbox: [${a.bbox.join(', ')}], blocks: [${a.blocks.map((b) => `'${b}'`).join(', ')}], format: '${EXT}' },`).join('\n')}\n];\n`,
);
console.log(`${entries.length} archivi; ${CONFIG} aggiornato`);
