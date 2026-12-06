import { gunzipSync } from 'node:zlib';
import { Compression, PMTiles, type Source } from 'pmtiles';
import { describe, expect, it } from 'vitest';
import { buildPmtiles, type PmTile } from '../scripts/lib/pmtiles';

/** Sorgente in memoria per il lettore ufficiale; conta le richieste come farebbe il browser. */
function memorySource(buf: Uint8Array): Source & { reads: number } {
  return {
    reads: 0,
    getKey: () => 'mem',
    async getBytes(offset, length) {
      this.reads++;
      return { data: buf.slice(offset, offset + length).buffer };
    },
  };
}
const gunzip = async (b: ArrayBuffer, c: Compression) => (c === Compression.Gzip ? new Uint8Array(gunzipSync(new Uint8Array(b))).buffer : b);
const tile = (z: number, x: number, y: number, fill = z * 31 + x * 7 + y): PmTile => ({ z, x, y, data: Uint8Array.from({ length: 20 + (fill % 13) }, (_, i) => (fill + i) % 256) });
const opts = { bounds: [11.75, 46.46, 11.79, 46.49] as [number, number, number, number], minZoom: 12, maxZoom: 14, metadata: { id: 'prova', resolutionM: 0.5 } };

describe('buildPmtiles', () => {
  const tiles = [tile(12, 2181, 1459), tile(13, 4363, 2918), tile(13, 4362, 2918), tile(14, 8726, 5837), tile(14, 8727, 5837)];

  it('is read back by the official pmtiles reader (header, metadata, tiles, missing tiles)', async () => {
    const p = new PMTiles(memorySource(buildPmtiles(tiles, opts)), undefined, gunzip);
    const h = await p.getHeader();
    expect([h.specVersion, h.minZoom, h.maxZoom, h.tileType, h.numAddressedTiles]).toEqual([3, 12, 14, 2, 5]);
    expect(h.minLon).toBeCloseTo(11.75, 6);
    expect(h.maxLat).toBeCloseTo(46.49, 6);
    expect(await p.getMetadata()).toEqual(opts.metadata);
    for (const t of tiles) expect(new Uint8Array((await p.getZxy(t.z, t.x, t.y))!.data)).toEqual(t.data);
    expect(await p.getZxy(14, 0, 0)).toBeUndefined();
  });

  it('stores identical tiles once and still serves each one', async () => {
    const same = [0, 1, 2, 3].map((i) => tile(14, 8726 + (i % 2), 5837 + (i >> 1), 99));
    const buf = buildPmtiles(same, opts);
    const p = new PMTiles(memorySource(buf), undefined, gunzip);
    const h = await p.getHeader();
    expect(h.numTileContents).toBe(1);
    for (const t of same) expect(new Uint8Array((await p.getZxy(t.z, t.x, t.y))!.data)).toEqual(t.data);
  });

  it('uses leaf directories when the root is too large', async () => {
    const many: PmTile[] = [];
    for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) many.push(tile(14, 8700 + x, 5820 + y));
    const p = new PMTiles(memorySource(buildPmtiles(many, { ...opts, maxRootEntries: 10 })), undefined, gunzip);
    const h = await p.getHeader();
    expect(h.leafDirectoryLength).toBeGreaterThan(0);
    for (const t of [many[0], many[77], many[255]]) expect(new Uint8Array((await p.getZxy(t.z, t.x, t.y))!.data)).toEqual(t.data);
  });

  it('rejects duplicate tiles', () => {
    expect(() => buildPmtiles([tile(12, 1, 1), tile(12, 1, 1)], opts)).toThrow(/duplicata/);
  });
});
