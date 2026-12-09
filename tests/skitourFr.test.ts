import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS } from '../src/config/sources';
import { SKITOUR_FR_ARCHIVE } from '../src/config/skitourFr';
import { skitourFrFacts, skitourFrLayers, skitourFrSource, SKITOUR_FR_SOURCE_ID, skitourFrUrl } from '../src/map/skitourFr';
import { skitourLayers } from '../src/map/skitours';
import { buildStyle, trailStack } from '../src/map/style';
import { DEM_ARCHIVES } from '../worker/dem';

describe('skitour.fr topo tracks', () => {
  const o = { terrain: 'hd' as const, imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, skitoursUrl: 'https://x.example/c2c.geojson', skitourFrUrl: 'https://w.example/dem/skitour-topos.pmtiles' };

  it('only in ski mode with the archive, valid style, under the Camptocamp layers', () => {
    const ski = buildStyle({ ...o, sport: 'ski' });
    expect(validateStyleMin(ski)).toEqual([]);
    expect(ski.sources[SKITOUR_FR_SOURCE_ID]).toEqual(skitourFrSource(o.skitourFrUrl));
    const ids = ski.layers.map((l) => l.id);
    for (const l of skitourFrLayers(true)) expect(ids).toContain(l.id);
    expect(ids.indexOf('skitour-fr-name')).toBeLessThan(ids.indexOf(skitourLayers(true)[0].id));
    const hiking = buildStyle({ ...o, sport: 'hiking' });
    expect(hiking.sources[SKITOUR_FR_SOURCE_ID]).toBeUndefined();
    expect(hiking.layers.some((l) => l.id.startsWith('skitour-fr'))).toBe(false);
    const noArchive = buildStyle({ ...o, sport: 'ski', skitourFrUrl: undefined });
    expect(noArchive.sources[SKITOUR_FR_SOURCE_ID]).toBeUndefined();
    expect(noArchive.layers.some((l) => l.id.startsWith('skitour-fr'))).toBe(false);
    expect(trailStack(true, 'ski', false, false, true).some((l) => l.id === 'skitour-fr-track')).toBe(true);
  });

  it('attribution names source, licence and the change', () => {
    const a = (skitourFrSource('u') as { attribution: string }).attribution;
    expect(a).toContain('skitour.fr');
    expect(a).toContain('CC BY-SA 4.0');
    expect(a).toContain('creativecommons.org/licenses/by-sa/4.0');
    expect(a).toContain('semplificate');
  });

  it('archive served by the Worker', () => {
    expect(DEM_ARCHIVES).toContain(SKITOUR_FR_ARCHIVE);
  });

  it('card rows and link', () => {
    expect(skitourFrFacts({ id: 8867, dup: '925', ori: 'S', ski: '2.1', expo: '1', diff: 'R', massif: 'Dolomites' })).toEqual([
      'dislivello 925 m · orientamento S',
      'Difficoltà: sci 2.1 (Toponeige) · E1 · alpinistica R',
      'Massiccio: Dolomites',
    ]);
    expect(skitourFrFacts({ id: 1, dup: '0' })).toEqual(['Difficoltà non indicata']);
    expect(skitourFrUrl(8867)).toBe('https://skitour.fr/topos/8867');
  });
});
