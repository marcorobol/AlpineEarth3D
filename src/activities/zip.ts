/**
 * Lettore minimo di archivi ZIP (APPNOTE di PKWARE): indice centrale, metodi 0 (stored) e 8 (deflate), ZIP64.
 *
 * Legge solo i pezzi che servono con Blob.slice: l'archivio di Strava può pesare gigabyte (foto comprese) e non
 * va caricato intero in memoria. Voci cifrate o con altri metodi di compressione: errore sulla singola voce.
 */
import { decompress } from './decompress';

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  /** Posizione dell'intestazione locale. */
  offset: number;
  encrypted: boolean;
}

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_LOC64 = 0x07064b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

async function bytes(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true));

export async function readZipIndex(blob: Blob): Promise<ZipEntry[]> {
  // Fine dell'indice centrale: 22 byte più un commento di al massimo 65.535 byte.
  const tailStart = Math.max(0, blob.size - 22 - 0xffff);
  const tail = await bytes(blob, tailStart, blob.size);
  let p = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--)
    if (tail.getUint32(i, true) === SIG_EOCD) {
      p = i;
      break;
    }
  if (p < 0) throw new Error('non è un archivio ZIP');
  let count = tail.getUint16(p + 10, true);
  let cdSize = tail.getUint32(p + 12, true);
  let cdOffset = tail.getUint32(p + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    // ZIP64: il localizzatore (20 byte) precede la fine dell'indice.
    const locAt = tailStart + p - 20;
    const loc = await bytes(blob, locAt, locAt + 20);
    if (loc.getUint32(0, true) !== SIG_LOC64) throw new Error('ZIP64 non valido');
    const recAt = u64(loc, 8);
    const rec = await bytes(blob, recAt, recAt + 56);
    if (rec.getUint32(0, true) !== SIG_EOCD64) throw new Error('ZIP64 non valido');
    count = u64(rec, 32);
    cdSize = u64(rec, 40);
    cdOffset = u64(rec, 48);
  }
  const cd = await bytes(blob, cdOffset, cdOffset + cdSize);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let o = 0;
  for (let n = 0; n < count && o + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(o, true) !== SIG_CEN) throw new Error('indice dello ZIP danneggiato');
    const flags = cd.getUint16(o + 8, true);
    const method = cd.getUint16(o + 10, true);
    let compressedSize = cd.getUint32(o + 20, true);
    let size = cd.getUint32(o + 24, true);
    const nameLen = cd.getUint16(o + 28, true);
    const extraLen = cd.getUint16(o + 30, true);
    const commentLen = cd.getUint16(o + 32, true);
    let offset = cd.getUint32(o + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + o + 46, nameLen));
    // Campo extra ZIP64 (id 1): solo i valori che nell'intestazione valgono 0xFFFFFFFF, in quest'ordine.
    let e = o + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cd.getUint16(e, true);
      const len = cd.getUint16(e + 2, true);
      if (id === 1) {
        let q = e + 4;
        if (size === 0xffffffff) {
          size = u64(cd, q);
          q += 8;
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = u64(cd, q);
          q += 8;
        }
        if (offset === 0xffffffff) offset = u64(cd, q);
      }
      e += 4 + len;
    }
    out.push({ name, method, compressedSize, size, offset, encrypted: (flags & 1) === 1 });
    o += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Contenuto decompresso di una voce. */
export async function readZipEntry(blob: Blob, e: ZipEntry): Promise<Uint8Array> {
  if (e.encrypted) throw new Error('voce cifrata');
  const h = await bytes(blob, e.offset, e.offset + 30);
  if (h.getUint32(0, true) !== SIG_LOC) throw new Error('voce dello ZIP danneggiata');
  const start = e.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  const data = blob.slice(start, start + e.compressedSize);
  if (e.method === 0) return new Uint8Array(await data.arrayBuffer());
  if (e.method === 8) return decompress(data, 'deflate-raw');
  throw new Error(`compressione ZIP non supportata (metodo ${e.method})`);
}
