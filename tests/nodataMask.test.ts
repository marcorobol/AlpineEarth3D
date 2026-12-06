import { describe, expect, it } from 'vitest';
import { bboxWidthFromUrl, maskConnectedNearWhite, maskFlatNearWhite } from '../src/lib/nodataMask';

/** Costruisce una tessera w×h da una griglia di caratteri: W bianco, G verde, T trasparente. */
function tile(rows: string[]): { data: Uint8ClampedArray; w: number; h: number } {
  const h = rows.length;
  const w = rows[0].length;
  const data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) =>
    [...r].forEach((c, x) => {
      const i = (y * w + x) * 4;
      const px = c === 'W' ? [255, 255, 255, 255] : c === 'N' ? [250, 251, 249, 255] : c === 'T' ? [0, 0, 0, 0] : [60, 120, 40, 255];
      data.set(px, i);
    }),
  );
  return { data, w, h };
}
const alpha = (t: ReturnType<typeof tile>) =>
  Array.from({ length: t.h }, (_, y) =>
    Array.from({ length: t.w }, (_, x) => (t.data[(y * t.w + x) * 4 + 3] === 0 ? '.' : '#')).join(''),
  );

describe('maskConnectedNearWhite', () => {
  it('clears white (and near-white) connected to the tile edge', () => {
    const t = tile(['WWNGG', 'WNGGG', 'WGGGG']);
    maskConnectedNearWhite(t.data, t.w, t.h);
    expect(alpha(t)).toEqual(['...##', '..###', '.####']);
  });

  it('keeps isolated white blobs (roofs) inside data', () => {
    const t = tile(['GGGGG', 'GWWGG', 'GWWGG', 'GGGGG']);
    expect(maskConnectedNearWhite(t.data, t.w, t.h)).toBe(0);
    expect(alpha(t)).toEqual(['#####', '#####', '#####', '#####']);
  });

  it('clears white touching already-transparent pixels', () => {
    const t = tile(['GGGGG', 'GTWWG', 'GGGGG']);
    maskConnectedNearWhite(t.data, t.w, t.h);
    expect(alpha(t)).toEqual(['#####', '#...#', '#####']);
  });

  it('extracts bbox width from WMS URL', () => {
    expect(bboxWidthFromUrl('x?CRS=EPSG:3857&BBOX=100,5,2546.5,10&WIDTH=256')).toBeCloseTo(2446.5);
    expect(bboxWidthFromUrl('x?BBOX=-1e3,0,1e3,1')).toBe(2000);
    expect(bboxWidthFromUrl('x?nobbox')).toBeNull();
  });
});

/** Tessera w×h quasi-bianca: `fill` piatta a sinistra di `edge`, "dati" a destra. */
function split(w: number, h: number, edge: number, right: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set(x < edge ? [252, 252, 251, 255] : right(x, y), (y * w + x) * 4);
  return data;
}
const cleared = (d: Uint8ClampedArray) => d.filter((_, i) => i % 4 === 3 && d[i] === 0).length;

describe('maskFlatNearWhite', () => {
  it('clears flat near-white fill touching the edge (Pordoi, 2026-12-06)', () => {
    const d = split(32, 32, 16, () => [90, 110, 70, 255]);
    expect(maskFlatNearWhite(d, 32, 32)).toBe(16 * 32);
    expect(cleared(d)).toBe(16 * 32);
  });

  it('follows slow fill gradients down to 247 (blue)', () => {
    const d = split(32, 32, 0, (x) => [252, 249, 252 - Math.floor(x / 6), 255]);
    expect(maskFlatNearWhite(d, 32, 32)).toBe(32 * 32);
  });

  it('keeps textured snow even if bright and touching the edge', () => {
    // Neve: quasi-bianco con salti > tolleranza tra pixel adiacenti (scacchiera 248/255).
    const d = split(32, 32, 0, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [248, 249, 250, 255]));
    expect(maskFlatNearWhite(d, 32, 32)).toBe(0);
  });

  it('keeps flat white roofs not touching the edge and small edge patches', () => {
    const d = split(32, 32, 0, (x, y) => (x > 10 && x < 20 && y > 10 && y < 20 ? [255, 255, 255, 255] : [90, 110, 70, 255]));
    expect(maskFlatNearWhite(d, 32, 32)).toBe(0);
    const e = split(32, 32, 0, (x, y) => (x < 4 && y < 4 ? [253, 253, 253, 255] : [90, 110, 70, 255]));
    expect(maskFlatNearWhite(e, 32, 32)).toBe(0);
  });
});
