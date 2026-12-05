import { describe, expect, it } from 'vitest';
import { bboxWidthFromUrl, maskConnectedNearWhite } from '../src/lib/nodataMask';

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
