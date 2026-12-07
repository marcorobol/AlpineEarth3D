/**
 * Impacchetta le tessere z12–z16 del Trentino (scripts/build-tn-region.ts) in archivi PMTiles sotto
 * il limite di wrangler (315 MB per file), raggruppando blocchi z12 interi per colonne, e scrive
 * src/config/tnDsmRegion.ts con identificativi e confini (letto da app e Worker).
 *
 *   npm run tiles:region:pack -- [cartella tessere] [cartella archivi]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { m3857ToLngLat, tileBounds3857 } from '../src/lib/mercator';
import { buildPmtiles, type PmTile } from './lib/pmtiles';

const DIR = process.argv[2] ?? 'data/tiles/tn-dsm-region';
const OUT = process.argv[3] ?? 'data/tiles';
const LIMIT = 290 * 1048576;
const BLOCK_Z = 12;
const MAXZ = 16;

interface Done {
  block: string;
  bytes: number;
}
const done: Done[] = readdirSync(join(DIR, '.done')).map((f) => JSON.parse(readFileSync(join(DIR, '.done', f), 'utf8')) as Done);
const xy = (k: string) => k.split('/').map(Number) as [number, number];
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
  const id = `tn-dsm-z16-${String(gi + 1).padStart(2, '0')}`;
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
          const file = join(col, `${y}.png`);
          if (existsSync(file)) tiles.push({ z, x, y, data: readFileSync(file) });
        }
      }
    }
  }
  const [w, s] = m3857ToLngLat(minX, minY);
  const [e, n] = m3857ToLngLat(maxX, maxY);
  const bbox = [w, s, e, n].map((v) => +v.toFixed(5)) as [number, number, number, number];
  const buf = buildPmtiles(tiles, { bounds: bbox, minZoom: BLOCK_Z, maxZoom: MAXZ, metadata: { ...meta, id, bounds: bbox, blocks: g.map((d) => d.block) } });
  if (buf.length > 315e6) throw new Error(`${id}: ${buf.length} byte, oltre il limite di wrangler`);
  writeFileSync(join(OUT, `${id}.pmtiles`), buf);
  entries.push({ id, bbox, blocks: g.map((d) => d.block) });
  console.log(`${id}: ${g.length} blocchi, ${tiles.length} tessere, ${(buf.length / 1048576).toFixed(1)} MiB`);
});

writeFileSync(
  'src/config/tnDsmRegion.ts',
  `/**\n * Archivi DSM Trentino z16 (tutta la provincia), generati da scripts/pack-tn-region.ts il ${new Date().toISOString().slice(0, 10)}.\n * Non modificare a mano: rigenerare con \`npm run tiles:region:pack\`.\n * \`blocks\`: tessere z12 contenute (l'app chiede all'archivio solo le tessere dei suoi blocchi).\n */\nexport const TN_DSM_REGION: { id: string; bbox: [number, number, number, number]; blocks: string[] }[] = [\n${entries.map((a) => `  { id: '${a.id}', bbox: [${a.bbox.join(', ')}], blocks: [${a.blocks.map((b) => `'${b}'`).join(', ')}] },`).join('\n')}\n];\n`,
);
console.log(`${entries.length} archivi; src/config/tnDsmRegion.ts aggiornato`);
