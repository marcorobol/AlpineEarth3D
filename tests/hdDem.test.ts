import { describe, expect, it } from 'vitest';
import { HdDem } from '../src/dem/hdDem';
import type { DemLayer } from '../src/dem/layers';
import { tileBounds3857 } from '../src/lib/mercator';

// Strato sintetico: quota = funzione lineare delle coordinate 3857 ai centri dei pixel del riquadro.
const plane: DemLayer = {
  id: 'plane',
  label: 'plane',
  resolutionM: 1,
  minZoom: 0,
  bounds: [-180, -85, 180, 85],
  async sampleBox(b, n) {
    const px = (b.maxX - b.minX) / n;
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) out[j * n + i] = 0.001 * (b.minX + (i + 0.5) * px) - 0.002 * (b.maxY - (j + 0.5) * px);
    return out;
  },
};

describe('HdDem.heights (heightmap CesiumJS)', () => {
  it('mette primo e ultimo campione sui bordi della tessera, condivisi con le vicine', async () => {
    const hd = new HdDem([plane]);
    const m = 9, z = 16, x = 34913, y = 23270;
    const a = (await hd.heights(z, x, y, m))!;
    const right = (await hd.heights(z, x + 1, y, m))!;
    const below = (await hd.heights(z, x, y + 1, m))!;
    const b = tileBounds3857(z, x, y);
    const f = (mx: number, my: number) => 0.001 * mx - 0.002 * my;
    expect(a[0]).toBeCloseTo(f(b.minX, b.maxY), 2); // angolo NW
    expect(a[m * m - 1]).toBeCloseTo(f(b.maxX, b.minY), 2); // angolo SE
    for (let j = 0; j < m; j++) expect(a[j * m + m - 1]).toBeCloseTo(right[j * m], 3);
    for (let i = 0; i < m; i++) expect(a[(m - 1) * m + i]).toBeCloseTo(below[i], 3);
  });

  it('restituisce null senza dati', async () => {
    const empty: DemLayer = { ...plane, sampleBox: async () => null };
    expect(await new HdDem([empty]).heights(10, 0, 0, 5)).toBeNull();
  });
});
