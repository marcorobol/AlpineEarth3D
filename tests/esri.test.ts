import { describe, expect, it } from 'vitest';
import { esriLyngen, IMAGERY, LYNGEN_BOUNDS } from '../src/config/sources';
import { activeAttributions, shortCredits } from '../src/map/credits';
import { tileRule } from '../src/sw/policy';
import { NOT_CACHED } from '../src/offline/download';

describe('Esri World Imagery on the Lyngen Alps (only with an API key)', () => {
  const s = esriLyngen('chiave di prova/+');

  it('keyed tile endpoint, z/y/x order, key URL-encoded, limited to the Lyngen from z12', () => {
    expect(s.tiles[0]).toBe(
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=chiave%20di%20prova%2F%2B',
    );
    expect(s).toMatchObject({ bounds: LYNGEN_BOUNDS, minzoom: 12, maxzoom: 18, tileSize: 256 });
  });

  it('no key in the test build: the layer does not exist', () => {
    expect(IMAGERY.some((x) => x.id === s.id)).toBe(false);
  });

  it('never stored for offline use (terms not verified)', () => {
    expect(tileRule(new URL(s.tiles[0].replace('{z}/{y}/{x}', '16/7920/36400')))).toBeNull();
    expect(NOT_CACHED.test(s.tiles[0])).toBe(true);
  });

  it('credited as "Powered by Esri" only on the Lyngen', () => {
    const src = { id: s.id, type: 'raster', attribution: s.attribution, bounds: s.bounds as [number, number, number, number], minzoom: s.minzoom, tileSize: 256 };
    expect(shortCredits(activeAttributions([src], { bounds: [19.9, 69.5, 20.0, 69.55], zoom: 14 })).map((c) => c.text)).toEqual(['Powered by Esri (Vantor, Earthstar Geographics)']);
    expect(activeAttributions([src], { bounds: [11.7, 46.4, 11.9, 46.6], zoom: 14 })).toEqual([]);
    expect(s.attribution).toMatch(/Powered by .*Esri/);
  });
});
