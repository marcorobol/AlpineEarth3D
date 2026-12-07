import { describe, expect, it } from 'vitest';
import { ESRI_WORLD_ID, esriWorld, IMAGERY, IMAGERY_SETS } from '../src/config/sources';
import { activeAttributions, shortCredits } from '../src/map/credits';
import { drawRank } from '../src/map/style';
import { drawnAtZoom } from '../src/map/coverage';
import { tileRule } from '../src/sw/policy';
import { NOT_CACHED } from '../src/offline/download';

describe('Esri World Imagery (only with an API key)', () => {
  const s = esriWorld('chiave di prova/+');

  it('keyed tile endpoint, z/y/x order, key URL-encoded, worldwide from z12', () => {
    expect(s.tiles[0]).toBe(
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=chiave%20di%20prova%2F%2B',
    );
    expect(s).toMatchObject({ id: ESRI_WORLD_ID, minzoom: 12, maxzoom: 19, tileSize: 256 });
    expect(s.bounds).toBeUndefined();
    // Risoluzione variabile per zona: non se ne dichiara una.
    expect(s.resolutionM).toBeUndefined();
  });

  it('drawn above Sentinel-2 and below every official orthophoto', () => {
    const s2 = IMAGERY.find((x) => x.fallback)!;
    expect(drawRank(s)).toBeGreaterThan(drawRank(s2));
    for (const o of IMAGERY.filter((x) => !x.fallback)) expect(drawRank(s)).toBeLessThan(drawRank(o));
  });

  it('no key in the test build: the layer and its set entries do not exist', () => {
    expect(IMAGERY.some((x) => x.id === ESRI_WORLD_ID)).toBe(false);
    expect(IMAGERY_SETS.some((set) => set.layers.includes(ESRI_WORLD_ID))).toBe(false);
  });

  it('the info bar names Esri only where it is drawn (from map zoom 11)', () => {
    expect(drawnAtZoom(s, 10)).toBe(false);
    expect(drawnAtZoom(s, 11)).toBe(true);
    expect(drawnAtZoom({ tileSize: 256 }, 0)).toBe(true);
  });

  it('never stored for offline use nor downloaded (cache only within the 24 h HTTP headers)', () => {
    expect(tileRule(new URL(s.tiles[0].replace('{z}/{y}/{x}', '16/7920/36400')))).toBeNull();
    expect(NOT_CACHED.test(s.tiles[0])).toBe(true);
  });

  it('credited as "Powered by Esri" from z11 (256 px tiles load one level up)', () => {
    const src = { id: s.id, type: 'raster', attribution: s.attribution, minzoom: s.minzoom, tileSize: 256 };
    const view = (zoom: number) => shortCredits(activeAttributions([src], { bounds: [11.7, 46.4, 11.9, 46.6], zoom })).map((c) => c.text);
    expect(view(14)).toEqual(['Powered by Esri (Vantor, Earthstar Geographics)']);
    expect(view(10)).toEqual([]);
    expect(s.attribution).toMatch(/Powered by .*Esri/);
  });
});
