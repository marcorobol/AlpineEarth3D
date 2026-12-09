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

const insideAny = (p: [number, number]) => OSM_TRAILS_REGION.some((ring) => inside(p, ring));

describe('OSM trails region', () => {
  it('closed rings: the Alps extract and the Lyngen box', () => {
    expect(OSM_TRAILS_REGION).toHaveLength(2);
    expect(OSM_TRAILS_REGION[0].length).toBeGreaterThan(80);
    for (const ring of OSM_TRAILS_REGION) expect(ring[0]).toEqual(ring.at(-1));
  });

  it('contains the Alps and Lyngen, not the plains, the Apennines or Tromsø city', () => {
    // Trento, Dolomiti, Bolzano, Chamonix, Zermatt, Innsbruck, Julian Alps, Lyngen Alps.
    for (const p of [[11.12, 46.07], [11.85, 46.5], [11.35, 46.5], [6.87, 45.92], [7.75, 46.02], [11.4, 47.27], [13.84, 46.38], [20.2, 69.6]] as [number, number][]) expect(insideAny(p)).toBe(true);
    // Bologna, Milano, Genova, Tromsø.
    for (const p of [[11.34, 44.49], [9.19, 45.46], [8.93, 44.41], [18.95, 69.65]] as [number, number][]) expect(insideAny(p)).toBe(false);
  });

  it('archive served by the Worker', () => {
    expect(DEM_ARCHIVES).toContain(OSM_TRAILS_ARCHIVE);
  });
});
