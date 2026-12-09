import { gzipSync } from 'node:zlib';
import { zxyToTileId } from 'pmtiles';

/**
 * Scrittore minimo di archivi PMTiles v3 (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md):
 * un solo file con tutte le tessere, letto dal browser con richieste HTTP Range da uno storage statico.
 * Directory compresse gzip, tessere PNG non ricompresse (le MVT gzip, da chi chiama, con tileCompression: 2), ordinate per TileID (archivio "clustered").
 * Le tessere identiche (es. completamente vuote) sono scritte una volta sola.
 */
export interface PmTile {
  z: number;
  x: number;
  y: number;
  data: Uint8Array;
}

export interface PmArchiveOptions {
  /** [ovest, sud, est, nord] in gradi. */
  bounds: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
  /** Metadati JSON liberi (attribuzione, risoluzione, ...). */
  metadata: Record<string, unknown>;
  /** 2 = PNG (default). */
  tileType?: number;
  /** Compressione delle tessere già applicata da chi chiama: 1 nessuna (default, PNG), 2 gzip (MVT). */
  tileCompression?: 1 | 2;
  /** Voci massime nella directory radice prima di passare alle directory foglia (test). */
  maxRootEntries?: number;
}

interface Entry {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
}

const HEADER_BYTES = 127;
/** La specifica chiede che intestazione + directory radice stiano nei primi 16 KiB. */
const ROOT_LIMIT = 16384 - HEADER_BYTES;

function writeVarint(out: number[], v: number): void {
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);
}

/** Codifica una directory: conteggio, delta dei TileID, run length, lunghezze, offset (0 = contiguo). */
export function encodeDirectory(entries: Entry[]): Uint8Array {
  const out: number[] = [];
  writeVarint(out, entries.length);
  let last = 0;
  for (const e of entries) {
    writeVarint(out, e.tileId - last);
    last = e.tileId;
  }
  for (const e of entries) writeVarint(out, e.runLength);
  for (const e of entries) writeVarint(out, e.length);
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    writeVarint(out, i > 0 && e.offset === prev.offset + prev.length ? 0 : e.offset + 1);
  });
  return gzipSync(Uint8Array.from(out));
}

/** Directory radice e foglie: se la radice non sta nei 16 KiB, le voci vanno in foglie da `leafSize`. */
function buildDirectories(entries: Entry[], maxRoot: number): { root: Uint8Array; leaves: Uint8Array } {
  if (entries.length <= maxRoot) {
    const root = encodeDirectory(entries);
    if (root.length <= ROOT_LIMIT) return { root, leaves: new Uint8Array(0) };
  }
  for (let leafSize = Math.max(1, Math.min(4096, maxRoot)); ; leafSize *= 2) {
    const rootEntries: Entry[] = [];
    const leafParts: Uint8Array[] = [];
    let offset = 0;
    for (let i = 0; i < entries.length; i += leafSize) {
      const leaf = encodeDirectory(entries.slice(i, i + leafSize));
      rootEntries.push({ tileId: entries[i].tileId, offset, length: leaf.length, runLength: 0 });
      leafParts.push(leaf);
      offset += leaf.length;
    }
    const root = encodeDirectory(rootEntries);
    if (rootEntries.length <= maxRoot && root.length <= ROOT_LIMIT) return { root, leaves: concat(leafParts) };
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const key = (d: Uint8Array): string => `${d.length}:${Buffer.from(d).toString('base64')}`;

export function buildPmtiles(tiles: PmTile[], o: PmArchiveOptions): Uint8Array {
  const sorted = tiles.map((t) => ({ id: zxyToTileId(t.z, t.x, t.y), data: t.data })).sort((a, b) => a.id - b.id);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].id === sorted[i - 1].id) throw new Error(`tessera duplicata (TileID ${sorted[i].id})`);

  const entries: Entry[] = [];
  const parts: Uint8Array[] = [];
  const seen = new Map<string, { offset: number; length: number }>();
  let dataLength = 0;
  for (const t of sorted) {
    const k = key(t.data);
    let at = seen.get(k);
    if (!at) {
      at = { offset: dataLength, length: t.data.length };
      seen.set(k, at);
      parts.push(t.data);
      dataLength += t.data.length;
    }
    const prev = entries.at(-1);
    // Stessa tessera ripetuta su TileID consecutivi: una voce con run length.
    if (prev && prev.offset === at.offset && prev.tileId + prev.runLength === t.id) prev.runLength++;
    else entries.push({ tileId: t.id, offset: at.offset, length: at.length, runLength: 1 });
  }

  const { root, leaves } = buildDirectories(entries, o.maxRootEntries ?? Infinity);
  const metadata = gzipSync(Buffer.from(JSON.stringify(o.metadata)));
  const rootOffset = HEADER_BYTES;
  const metadataOffset = rootOffset + root.length;
  const leavesOffset = metadataOffset + metadata.length;
  const dataOffset = leavesOffset + leaves.length;

  const header = new DataView(new ArrayBuffer(HEADER_BYTES));
  [...'PMTiles'].forEach((c, i) => header.setUint8(i, c.charCodeAt(0)));
  header.setUint8(7, 3);
  const u64 = (pos: number, v: number) => header.setBigUint64(pos, BigInt(v), true);
  u64(8, rootOffset);
  u64(16, root.length);
  u64(24, metadataOffset);
  u64(32, metadata.length);
  u64(40, leavesOffset);
  u64(48, leaves.length);
  u64(56, dataOffset);
  u64(64, dataLength);
  u64(72, sorted.length); // tessere indirizzate
  u64(80, entries.length); // voci di directory
  u64(88, seen.size); // contenuti distinti
  header.setUint8(96, 1); // clustered
  header.setUint8(97, 2); // directory: gzip
  header.setUint8(98, o.tileCompression ?? 1); // tessere: 1 nessuna compressione aggiuntiva, 2 gzip
  header.setUint8(99, o.tileType ?? 2);
  header.setUint8(100, o.minZoom);
  header.setUint8(101, o.maxZoom);
  const e7 = (pos: number, deg: number) => header.setInt32(pos, Math.round(deg * 1e7), true);
  const [w, s, e, n] = o.bounds;
  e7(102, w);
  e7(106, s);
  e7(110, e);
  e7(114, n);
  header.setUint8(118, o.minZoom);
  e7(119, (w + e) / 2);
  e7(123, (s + n) / 2);

  return concat([new Uint8Array(header.buffer), root, metadata, leaves, ...parts]);
}
