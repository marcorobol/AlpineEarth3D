import { readFileSync } from 'node:fs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS } from '../src/config/sources';
import { skitourFacts, skitourLayers, SKITOURS_FILE, SKITOURS_SOURCE_ID, skitourUrl, type SkitourProps } from '../src/map/skitours';
import { buildStyle } from '../src/map/style';

const data = JSON.parse(readFileSync(`public/${SKITOURS_FILE}`, 'utf8')) as GeoJSON.FeatureCollection<GeoJSON.Geometry, SkitourProps>;

describe('Camptocamp ski tours', () => {
  it('static copy: one point per route, tracks with the same properties, inside the box', () => {
    const points = data.features.filter((f) => f.geometry.type === 'Point');
    const tracks = data.features.filter((f) => f.geometry.type === 'MultiLineString');
    expect(points.length).toBeGreaterThan(500);
    expect(new Set(points.map((f) => f.properties.id)).size).toBe(points.length);
    const ids = new Set(points.map((f) => f.properties.id));
    for (const t of tracks) {
      expect(ids.has(t.properties.id)).toBe(true);
      expect(t.properties.track).toBe(1);
    }
    for (const f of points) {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
      expect(lon).toBeGreaterThan(10.3);
      expect(lon).toBeLessThan(12.6);
      expect(lat).toBeGreaterThan(45.5);
      expect(lat).toBeLessThan(47.2);
      expect(f.properties.name).toBeTruthy();
    }
  });

  it('only in ski mode, valid style, source added', () => {
    const o = { terrain: 'hd' as const, imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, skitoursUrl: 'https://x.example/data/c2c-skitours.geojson' };
    const ski = buildStyle({ ...o, sport: 'ski' });
    expect(validateStyleMin(ski)).toEqual([]);
    expect(ski.sources[SKITOURS_SOURCE_ID]).toBeDefined();
    for (const l of skitourLayers(true)) expect(ski.layers.map((x) => x.id)).toContain(l.id);
    const hiking = buildStyle({ ...o, sport: 'hiking' });
    expect(hiking.sources[SKITOURS_SOURCE_ID]).toBeUndefined();
    expect(hiking.layers.some((l) => l.id.startsWith('c2c-'))).toBe(false);
  });

  it('card rows', () => {
    expect(skitourFacts({ id: 1, emax: 3243, dup: 1060, ski: '3.2', lab: 'S3', exp: 'E2', ori: 'S W', q: 'draft' })).toEqual([
      'quota max 3243 m · dislivello 1060 m',
      'Difficoltà: sci 3.2 (Toponeige) · S3 (Labande) · E2',
      'Esposizione: S, W',
      'Scheda in bozza su Camptocamp',
    ]);
    expect(skitourFacts({ id: 2 })).toEqual(['Difficoltà non indicata']);
    expect(skitourUrl(1899853)).toBe('https://www.camptocamp.org/routes/1899853/it');
  });
});
