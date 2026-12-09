import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS } from '../src/config/sources';
import { SKITOUR_FR_ARCHIVE } from '../src/config/skitourFr';
import { skitourFrFacts, skitourFrLayers, skitourFrSource, SKITOUR_FR_SOURCE_ID, skitourFrUrl } from '../src/map/skitourFr';
import { skitourLayers } from '../src/map/skitours';
import { buildStyle, trailStack } from '../src/map/style';
import { DEM_ARCHIVES } from '../worker/dem';
import { freePadding, selectedLayers, SELECTED_LAYER_IDS } from '../src/ui/skitourCard';

describe('skitour.fr topo tracks', () => {
  const o = { terrain: 'hd' as const, imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, skitoursUrl: 'https://w.example/dem/c2c-skitours.pmtiles', skitourFrUrl: 'https://w.example/dem/skitour-topos.pmtiles' };

  it('only with the ski toggle and the archive, valid style, under the Camptocamp layers', () => {
    const ski = buildStyle({ ...o, ski: true });
    expect(validateStyleMin(ski)).toEqual([]);
    expect(ski.sources[SKITOUR_FR_SOURCE_ID]).toEqual(skitourFrSource(o.skitourFrUrl));
    const ids = ski.layers.map((l) => l.id);
    for (const l of skitourFrLayers(true)) expect(ids).toContain(l.id);
    expect(ids.indexOf('skitour-fr-name')).toBeLessThan(ids.indexOf(skitourLayers(true)[0].id));
    const hiking = buildStyle({ ...o, ski: false });
    expect(hiking.sources[SKITOUR_FR_SOURCE_ID]).toBeUndefined();
    expect(hiking.layers.some((l) => l.id.startsWith('skitour-fr'))).toBe(false);
    const noArchive = buildStyle({ ...o, ski: true, skitourFrUrl: undefined });
    expect(noArchive.sources[SKITOUR_FR_SOURCE_ID]).toBeUndefined();
    expect(noArchive.layers.some((l) => l.id.startsWith('skitour-fr'))).toBe(false);
    expect(trailStack(true, 'hiking', false, false, true, true).some((l) => l.id === 'skitour-fr-track')).toBe(true);
  });

  it('attribution names source, licence and the change', () => {
    const a = (skitourFrSource('u') as { attribution: string }).attribution;
    expect(a).toContain('skitour.fr');
    expect(a).toContain('CC BY-SA 4.0');
    expect(a).toContain('creativecommons.org/licenses/by-sa/4.0');
    expect(a).toContain('semplificate');
  });

  it('ski toggle independent of the trail map: itineraries over mtb trails or over no trails', () => {
    const vis = (st: ReturnType<typeof buildStyle>, id: string) => (st.layers.find((l) => l.id === id)?.layout as { visibility?: string } | undefined)?.visibility;
    const off = buildStyle({ ...o, trails: false, ski: true });
    expect(vis(off, 'trail-path')).toBe('none');
    expect(vis(off, 'skitour-fr-track')).toBe('visible');
    expect(vis(off, 'c2c-skitour-point')).toBe('visible');
    const mtb = buildStyle({ ...o, sport: 'mtb', ski: true });
    expect(validateStyleMin(mtb)).toEqual([]);
    expect(vis(mtb, 'skitour-fr-track')).toBe('visible');
  });

  it('selected itinerary: valid layers on both sources', () => {
    const ski = buildStyle({ ...o, ski: true });
    const fr = selectedLayers(SKITOUR_FR_SOURCE_ID, 8867);
    const c2c = selectedLayers('c2c-skitours', 12, 'point');
    expect(fr.map((l) => l.id)).toEqual(SELECTED_LAYER_IDS.slice(0, 2));
    expect(c2c.map((l) => l.id)).toEqual([...SELECTED_LAYER_IDS]);
    for (const extra of [fr, c2c]) expect(validateStyleMin({ ...ski, layers: [...ski.layers, ...extra] })).toEqual([]);
  });

  it('archive served by the Worker', () => {
    expect(DEM_ARCHIVES).toContain(SKITOUR_FR_ARCHIVE);
  });

  it('card rows and link', () => {
    expect(skitourFrFacts({ id: 8867, dup: '925', ori: 'S', ski: '2.1', expo: '1', diff: 'R', massif: 'Dolomites' })).toEqual([
      'Dolomites · D+ 925 m · S',
      'Sci 2.1 · E1 · alp. R',
    ]);
    expect(skitourFrFacts({ id: 1, dup: '0' })).toEqual(['Difficoltà non indicata']);
    expect(skitourFrUrl(8867)).toBe('https://skitour.fr/topos/8867');
  });

  it('free map area next to the route card: left on wide screens, above it on phones', () => {
    expect(freePadding({ width: 1400, height: 900 }, { left: 16, top: 400, right: 306, bottom: 780 })).toEqual({ top: 90, right: 72, bottom: 70, left: 322 });
    expect(freePadding({ width: 390, height: 800 }, { left: 8, top: 540, right: 382, bottom: 760 })).toEqual({ top: 90, right: 72, bottom: 276, left: 24 });
  });
});
