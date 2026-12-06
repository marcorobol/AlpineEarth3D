import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { parseEsriAscii, mosaic, downsampleQuad } from '../src/dem/ascii';
import { sampleBilinear } from '../src/dem/grid';
import { encodePngRgba } from '../scripts/lib/png';

const sheet = (xll: number, yll: number, rows: string[]): string =>
  `NCOLS 2\nNROWS 2\nXLLCENTER ${xll}\nYLLCENTER ${yll}\nCELLSIZE 0.5000\nNODATA_VALUE -9999\n${rows.join('\n')}\n`;

describe('ESRI ASCII', () => {
  it('converte XLLCENTER in angolo e NoData in NaN', () => {
    const { header, grid } = parseEsriAscii(sheet(100.25, 200.25, ['1 2', '3 -9999']));
    expect(header.xll).toBe(100);
    expect(header.yll).toBe(200);
    expect(grid.originY).toBe(201);
    expect(Array.from(grid.data.slice(0, 3))).toEqual([1, 2, 3]);
    expect(grid.data[3]).toBeNaN();
    // centro del pixel NW (riga in alto) = (100.25, 200.75)
    expect(sampleBilinear(grid, 100.25, 200.75)).toBeCloseTo(1);
  });

  it('rifiuta file troncati', () => {
    expect(() => parseEsriAscii(sheet(0.25, 0.25, ['1 2']))).toThrow(/attesi 4/);
  });

  it('unisce fogli adiacenti e lascia NaN nei buchi', () => {
    const a = parseEsriAscii(sheet(0.25, 0.25, ['1 2', '3 4'])).grid;
    const b = parseEsriAscii(sheet(1.25, 1.25, ['5 6', '7 8'])).grid;
    const m = mosaic([a, b]);
    expect([m.width, m.height, m.originX, m.originY]).toEqual([4, 4, 0, 2]);
    expect(Array.from(m.data.slice(2, 4))).toEqual([5, 6]); // b in alto a destra
    expect(Array.from(m.data.slice(8, 10))).toEqual([1, 2]); // a in basso a sinistra
    expect(m.data[0]).toBeNaN();
  });

  it('media 2×2 ignorando i NaN', () => {
    const n = 4;
    const nw = new Float32Array(n * n).fill(10);
    nw[0] = NaN;
    const out = downsampleQuad([nw, null, null, null], n);
    expect(out[0]).toBe(10);
    expect(out[1]).toBe(10);
    expect(out[2]).toBeNaN(); // quadrante NE assente
  });
});

describe('PNG', () => {
  it('produce un PNG RGBA valido e reversibile', () => {
    const w = 3, h = 2;
    const rgba = Uint8Array.from({ length: w * h * 4 }, (_, i) => (i * 37) & 0xff);
    const png = encodePngRgba(rgba, w, h);
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    const idat = png.indexOf('IDAT');
    const len = png.readUInt32BE(idat - 4);
    const raw = inflateSync(png.subarray(idat + 4, idat + 4 + len));
    const stride = w * 4;
    const back = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < stride; x++) {
        const left = x >= 4 ? back[y * stride + x - 4] : 0;
        back[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + left) & 0xff;
      }
    expect(Array.from(back)).toEqual(Array.from(rgba));
  });
});
