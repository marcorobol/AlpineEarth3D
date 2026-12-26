import { describe, expect, it } from 'vitest';
import { applyTopoLook, forgetTopoPaint } from '../src/map/topo';

/** Mappa finta: tiene solo le proprietà di disegno degli strati dei sentieri. */
function fakeMap(layers: Record<string, Record<string, unknown>>) {
  return {
    getLayer: (id: string) => (layers[id] ? { id, minzoom: 9 } : undefined),
    getPaintProperty: (id: string, p: string) => layers[id][p],
    setPaintProperty: (id: string, p: string, v: unknown) => void (layers[id][p] = v),
    setLayoutProperty: () => undefined,
    setLayerZoomRange: () => undefined,
    hasImage: () => true,
    addImage: () => undefined,
  };
}

describe('cartina e foto', () => {
  it('tornando alle foto restano i valori validi per entrambe le basi e tornano quelli originali degli altri', () => {
    forgetTopoPaint(['osm-trail', 'osm-trail-casing']);
    const layers = { 'osm-trail': { 'line-width': 'originale', 'line-dasharray': 'tratti', 'line-color': 'c' }, 'osm-trail-casing': { 'line-opacity': 0.35, 'line-width': 'bordo' } };
    const map = fakeMap(layers) as never;
    applyTopoLook(map, false);
    const photo = structuredClone(layers);
    expect(photo['osm-trail']['line-width']).not.toBe('originale'); // più marcati anche sulle foto
    expect(photo['osm-trail-casing']['line-opacity']).toBe(0.6);
    applyTopoLook(map, true);
    expect(layers['osm-trail']['line-width']).not.toEqual(photo['osm-trail']['line-width']);
    applyTopoLook(map, false);
    expect(layers).toEqual(photo);
    expect(layers['osm-trail']['line-dasharray']).toBe('tratti');
  });
});
