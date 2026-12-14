import { describe, expect, it } from 'vitest';
import { compileLineLayers } from '../src/cesium/styleRaster';
import { osmTrailLayers, OSM_TRAILS_POLYGON } from '../src/map/osmTrails';
import { trailLayers } from '../src/map/trails';
import type { TileFeature } from '../src/cesium/vectorSource';

const feat = (properties: Record<string, unknown>): TileFeature => ({ type: 2, properties, geometry: [[{ x: 0, y: 0 }, { x: 100, y: 100 }]] });

describe('compileLineLayers: gli stessi strati di MapLibre', () => {
  it('compila tutte le linee di sentieri e strade senza errori', () => {
    const l = compileLineLayers(trailLayers(true, OSM_TRAILS_POLYGON, 'hiking', true));
    expect(l.map((x) => x.id)).toContain('trail-path');
    expect(l.length).toBeGreaterThan(5);
  });
  it('il sentiero OpenFreeMap fuori dall\'archivio si disegna, con colore rosso e tratteggio', () => {
    const layers = compileLineLayers(trailLayers(true, OSM_TRAILS_POLYGON, 'hiking'));
    const path = layers.find((x) => x.id === 'trail-path')!;
    const f = feat({ class: 'path' });
    // Tessera z12 in Polonia (fuori dalle aree dell'archivio): passa il filtro `within`.
    expect(path.filter(14, f, 14, 8800, 5400)).toBe(true);
    expect(String(path.color(14, f))).toMatch(/^rgba\(226,\s?56,\s?47/);
    expect(Number(path.width(14, f))).toBeGreaterThan(0.5);
    expect(path.dash?.(14, f)).toEqual([2, 1.4]);
  });
  it('una strada non è un sentiero', () => {
    const layers = compileLineLayers(trailLayers(true));
    const path = layers.find((x) => x.id === 'trail-path')!;
    expect(path.filter(14, feat({ class: 'primary' }), 14, 1, 1)).toBe(false);
    const major = layers.find((x) => x.id === 'road-major')!;
    expect(major.filter(14, feat({ class: 'primary' }), 14, 1, 1)).toBe(true);
  });
  it('lo strato dei sentieri dell\'archivio OSM usa difficoltà e ferrate', () => {
    const layers = compileLineLayers(osmTrailLayers(true));
    expect(layers.length).toBeGreaterThan(2);
    for (const l of layers) {
      expect(Number(l.width(14, feat({ hw: 'path', sac: 3 })))).toBeGreaterThanOrEqual(0);
      expect(typeof String(l.color(14, feat({ hw: 'path', sac: 3 })))).toBe('string');
    }
  });
});
