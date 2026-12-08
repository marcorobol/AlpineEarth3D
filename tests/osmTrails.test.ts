import { describe, expect, it } from 'vitest';
import { OSM_TRAILS_ARCHIVE, OSM_TRAILS_REGION } from '../src/config/osmTrails';
import { DEM_ARCHIVES } from '../worker/dem';

/** Ray casting: punto [lon, lat] dentro l'anello. */
function inside([x, y]: [number, number], ring: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

describe('OSM trails region', () => {
  it('closed ring around the Nord-Est extract', () => {
    expect(OSM_TRAILS_REGION.length).toBeGreaterThan(100);
    expect(OSM_TRAILS_REGION[0]).toEqual(OSM_TRAILS_REGION.at(-1));
  });

  it('contains the Dolomites and the north-east, not Lombardy, Slovenia or Austria', () => {
    for (const p of [[11.12, 46.07], [11.35, 46.5], [11.85, 46.5], [12.24, 46.53], [13.77, 45.65], [11.34, 44.49]] as [number, number][]) expect(inside(p, OSM_TRAILS_REGION)).toBe(true);
    for (const p of [[9.19, 45.46], [10.13, 46.5], [14.5, 46.05], [11.4, 47.27]] as [number, number][]) expect(inside(p, OSM_TRAILS_REGION)).toBe(false);
  });

  it('archive served by the Worker', () => {
    expect(DEM_ARCHIVES).toContain(OSM_TRAILS_ARCHIVE);
  });
});
