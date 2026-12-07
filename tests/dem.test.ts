import { describe, expect, it } from 'vitest';
import { fuseByPriority, sampleBilinear, sourceHistogram, type Grid } from '../src/dem/grid';
import { decodeTerrarium, encodeTerrarium } from '../src/lib/terrarium';
import { groundPixelM, lngLatTo3857, m3857ToLngLat, tileBounds3857, tilePixelCenter } from '../src/lib/mercator';
import { m3857ToUtm32, utm32To3857 } from '../src/lib/proj';
import { LruCache, Semaphore } from '../src/lib/async';
import { buildWcsUrl } from '../src/dem/layers';

const grid = (data: number[], w: number, h: number, nodata: number | null = -9999): Grid => ({
  data: Float32Array.from(data), width: w, height: h, originX: 0, originY: h, resX: 1, resY: 1, nodata,
});

describe('terrarium', () => {
  it('round-trips elevations with 1/256 m precision', () => {
    const elev = Float32Array.from([0, 3152.37, -12.5, 1555.996, 4807.81]);
    const rgba = new Uint8ClampedArray(elev.length * 4);
    encodeTerrarium(elev, rgba);
    for (let i = 0; i < elev.length; i++) {
      expect(Math.abs(decodeTerrarium(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) - elev[i])).toBeLessThanOrEqual(1 / 512 + 1e-6);
      expect(rgba[i * 4 + 3]).toBe(255);
    }
  });

  it('encodes NaN as 0 m', () => {
    const rgba = new Uint8ClampedArray(4);
    encodeTerrarium(Float32Array.from([NaN]), rgba);
    expect(decodeTerrarium(rgba[0], rgba[1], rgba[2])).toBe(0);
  });
});

describe('sampleBilinear', () => {
  it('interpolates at pixel centres and between them', () => {
    const g = grid([0, 10, 20, 30], 2, 2);
    expect(sampleBilinear(g, 0.5, 1.5)).toBeCloseTo(0); // centre of (0,0)
    expect(sampleBilinear(g, 1.5, 0.5)).toBeCloseTo(30); // centre of (1,1)
    expect(sampleBilinear(g, 1, 1)).toBeCloseTo(15);
  });

  it('ignores NoData neighbours and returns NaN when none is valid', () => {
    const g = grid([-9999, 10, 20, 30], 2, 2);
    const v = sampleBilinear(g, 1, 1);
    expect(v).toBeGreaterThan(10);
    expect(v).toBeLessThan(30);
    expect(sampleBilinear(grid([-9999], 1, 1), 0.5, 0.5)).toBeNaN();
  });
});

describe('fuseByPriority', () => {
  it('takes the first finite value per pixel and records its layer', () => {
    const hi = Float32Array.from([1, NaN, NaN]);
    const mid = Float32Array.from([2, 2, NaN]);
    const lo = Float32Array.from([3, 3, 3]);
    const { elev, src } = fuseByPriority([hi, null, mid, lo], 3);
    expect(Array.from(elev)).toEqual([1, 2, 3]);
    expect(Array.from(src)).toEqual([0, 2, 3]);
    expect(sourceHistogram(src, 4)).toEqual([1, 0, 1, 1, 0]);
  });
});

describe('mercator and projection', () => {
  it('round-trips lng/lat through EPSG:3857', () => {
    const [x, y] = lngLatTo3857(11.8285, 46.5085);
    const [lng, lat] = m3857ToLngLat(x, y);
    expect(lng).toBeCloseTo(11.8285, 9);
    expect(lat).toBeCloseTo(46.5085, 9);
  });

  it('tile bounds and pixel centres are consistent', () => {
    const b = tileBounds3857(1, 1, 0);
    expect(b.minX).toBeCloseTo(0);
    expect(b.minY).toBeCloseTo(0);
    const [cx, cy] = tilePixelCenter(b, 2, 0, 0);
    expect(cx).toBeCloseTo(b.maxX / 4);
    expect(cy).toBeCloseTo((b.maxY * 3) / 4);
  });

  it('ground pixel at z18/256 px around 46.5°N is ~0.41 m', () => {
    expect(groundPixelM(18, 256, 46.5)).toBeCloseTo(0.411, 2);
  });

  it('converts to UTM 32N: Piz Boè lands next to the DTM summit pixel', () => {
    // Verifica esterna 2026-12-05: nella finestra WCS DTM 2,5 m E 716948–717048, N 5154385–5154485
    // il pixel più alto (3151,1 m; quota nominale 3152 m) è a E 716983, N 5154485.
    const [e, n] = m3857ToUtm32(...lngLatTo3857(11.8285, 46.5085));
    expect(Math.hypot(e - 716983, n - 5154485)).toBeLessThan(80);
    const [x, y] = utm32To3857(e, n);
    const [lng, lat] = m3857ToLngLat(x, y);
    expect(lng).toBeCloseTo(11.8285, 6);
    expect(lat).toBeCloseTo(46.5085, 6);
  });
});

describe('async helpers', () => {
  it('LRU evicts the least recently used entry', () => {
    const c = new LruCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
  });

  it('Semaphore never exceeds the limit', async () => {
    const s = new Semaphore(2);
    let active = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        s.run(async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 5));
          active--;
        }),
      ),
    );
    expect(peak).toBe(2);
  });
});

describe('buildWcsUrl', () => {
  const w = { minE: 710000, maxE: 716000, minN: 5150000, maxN: 5156000 };
  it('subsets on CRS axes E/N and scales on grid axes i/j', () => {
    const u = buildWcsUrl('https://x/ows', 'cov', w, [300, 280]);
    expect(u).toContain('subset=E(710000.00,716000.00)');
    expect(u).toContain('subset=N(5150000.00,5156000.00)');
    expect(u).toContain('scaleSize=i(300),j(280)');
    expect(u).not.toMatch(/scaleSize=E/);
    expect(u).toContain('interpolation=http://www.opengis.net/def/interpolation/OGC/1/linear');
  });
  it('omits scaling when native resolution is requested', () => {
    const u = buildWcsUrl('https://x/ows', 'cov', w, null);
    expect(u).not.toContain('scaleSize');
    expect(u).not.toContain('interpolation');
  });
});

describe('Kartverket WCS 1.0.0 (Lyngen)', async () => {
  const { buildWcs10Url } = await import('../src/dem/layers');
  const { m3857ToUtm33 } = await import('../src/lib/proj');
  const { HD_DEM, LYNGEN_BOUNDS } = await import('../src/config/sources');
  it('builds a GeoTIFF request in UTM 33 with explicit size and bilinear resampling', () => {
    const u = buildWcs10Url('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm_somlos', 'las_dtm', 'EPSG:25833', { minE: 690660, maxE: 690724, minN: 7715213, maxN: 7715277 }, [128, 128]);
    expect(u).toContain('VERSION=1.0.0');
    expect(u).toContain('CRS=EPSG:25833');
    expect(u).toContain('BBOX=690660.00,7715213.00,690724.00,7715277.00');
    expect(u).toContain('WIDTH=128&HEIGHT=128&FORMAT=GeoTIFF&INTERPOLATION=bilinear');
  });
  it('projects Jiehkkevárri to the measured UTM 33 coordinates', () => {
    const [e, n] = m3857ToUtm33(...lngLatTo3857(19.8775, 69.4775));
    expect(e).toBeCloseTo(690660, -1);
    expect(n).toBeCloseTo(7715213, -1);
  });
  it('stays inside Norway (no NoData: outside the border the service returns 0 m)', () => {
    expect(HD_DEM.no05.bounds).toBe(LYNGEN_BOUNDS);
    // Treriksröset (confine SE-FI-NO) 20,55 E 69,06 N resta fuori
    expect(LYNGEN_BOUNDS[1]).toBeGreaterThan(69.06);
  });
});
