import { skitourenguruUrl } from '../src/ui/skitourCard';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS } from '../src/config/sources';
import { C2C_SKITOURS_ARCHIVE } from '../src/config/skitourFr';
import { skitourFacts, skitourLayers, skitoursSource, SKITOURS_SOURCE_ID, skitourUrl } from '../src/map/skitours';
import { buildStyle } from '../src/map/style';
import { DEM_ARCHIVES } from '../worker/dem';

describe('Camptocamp ski tours', () => {
  it('vector archive from the Worker, points and tracks on their own source layers', () => {
    expect(DEM_ARCHIVES).toContain(C2C_SKITOURS_ARCHIVE);
    expect(skitoursSource('https://w.example/dem/c2c-skitours.pmtiles')).toMatchObject({ type: 'vector', url: 'pmtiles://https://w.example/dem/c2c-skitours.pmtiles' });
    const byId = Object.fromEntries(skitourLayers(true).map((l) => [l.id, l as { 'source-layer'?: string }]));
    expect(byId['c2c-skitour-point']['source-layer']).toBe('point');
    expect(byId['c2c-skitour-name']['source-layer']).toBe('point');
    expect(byId['c2c-skitour-track']['source-layer']).toBe('track');
  });

  it('only with the ski toggle, valid style, source added', () => {
    const o = { terrain: 'hd' as const, imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, skitoursUrl: 'https://w.example/dem/c2c-skitours.pmtiles' };
    const ski = buildStyle({ ...o, ski: true });
    expect(validateStyleMin(ski)).toEqual([]);
    expect(ski.sources[SKITOURS_SOURCE_ID]).toBeDefined();
    for (const l of skitourLayers(true)) expect(ski.layers.map((x) => x.id)).toContain(l.id);
    const hiking = buildStyle({ ...o, ski: false });
    expect(hiking.sources[SKITOURS_SOURCE_ID]).toBeUndefined();
    expect(hiking.layers.some((l) => l.id.startsWith('c2c-'))).toBe(false);
  });

  it('card rows', () => {
    expect(skitourFacts({ id: 1, emax: 3243, dup: 1060, ski: '3.2', lab: 'S3', exp: 'E2', ori: 'S W', q: 'draft' })).toEqual([
      'Quota 3243 m · D+ 1060 m · S, W',
      'Sci 3.2 · S3 · E2',
      'Scheda in bozza su Camptocamp',
    ]);
    expect(skitourFacts({ id: 2 })).toEqual(['Difficoltà non indicata']);
    expect(skitourUrl(1899853)).toBe('https://www.camptocamp.org/routes/1899853/it');
  });
});

describe('link a Skitourenguru', () => {
  it('porta le coordinate, solo sulle Alpi', () => {
    expect(skitourenguruUrl(11.55, 46.15)).toBe('https://www.skitourenguru.com/?x=11.55000&y=46.15000&z=13&epsg=4326');
    expect(skitourenguruUrl(20.2, 69.6)).toBeNull();
  });
});
