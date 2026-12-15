import { describe, expect, it } from 'vitest';
import { downsample, lv95Cells, newestByCell, tierFor } from '../src/dem/swissDsm';
import { lngLatTo3857 } from '../src/lib/mercator';
import { m3857ToLv95 } from '../src/lib/proj';

const asset = (href: string, gsd = 0.5, type = 'image/tiff; application=geotiff; profile=cloud-optimized') => ({ href, type, 'eo:gsd': gsd });

describe('swissDsm', () => {
  it('sceglie per ogni km² l’anno più recente e il COG a 0,5 m', () => {
    const m = newestByCell([
      { id: 'swisssurface3d-raster_2010_2703-1159', assets: { a: asset('old.tif'), z: asset('x.zip', 0.5, 'application/x.ascii-xyz+zip') } },
      { id: 'swisssurface3d-raster_2021_2703-1159', assets: { a: asset('new.tif') } },
      { id: 'swisssurface3d-raster_2021_2703-1160', assets: { a: asset('coarse.tif', 2) } },
    ]);
    expect(m.get('2703-1159')).toBe('new.tif');
    expect(m.has('2703-1160')).toBe(false);
  });

  it('LV95: l’osservatorio vecchio di Berna è in (2600000, 1200000)', () => {
    const [x, y] = lngLatTo3857(7.4386324167, 46.9510827861);
    const [e, n] = m3857ToLv95(x, y);
    expect(Math.abs(e - 2600000)).toBeLessThan(0.5);
    expect(Math.abs(n - 1200000)).toBeLessThan(0.5);
  });

  it('chilometri toccati da una tessera: almeno uno, pochi a z16', () => {
    const [x, y] = lngLatTo3857(7.7491, 46.0207);
    const c = lv95Cells({ minX: x - 300, maxX: x + 300, minY: y - 300, maxY: y + 300 }, 256);
    const cells = (c.e1 - c.e0 + 1) * (c.n1 - c.n0 + 1);
    expect(cells).toBeGreaterThanOrEqual(1);
    expect(cells).toBeLessThanOrEqual(9);
    expect(c.e0).toBeGreaterThan(2620);
    expect(c.e0).toBeLessThan(2630);
  });

  it('passo della griglia per zoom e riduzione con media dei validi', () => {
    expect([14, 15, 16, 17, 18, 19].map(tierFor)).toEqual([4, 4, 2, 2, 1, 1]);
    const g = { data: new Float32Array([1, 3, NaN, -9999, 5, 7, 9, 11, 2, 2, 2, 2, 4, 4, 4, 4]), width: 4, height: 4, originX: 0, originY: 4, resX: 0.5, resY: 0.5, nodata: -9999 };
    const d = downsample(g, 2);
    expect([d.width, d.height, d.resX]).toEqual([2, 2, 1]);
    expect(Array.from(d.data)).toEqual([4, 10, 3, 3]);
  });
});
