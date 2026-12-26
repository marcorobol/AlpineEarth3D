import { describe, expect, it } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { DIM, dimTracks, isDimmable } from '../src/map/dimTracks';

function fakeMap() {
  const layers: Record<string, { type: string; paint: Record<string, unknown> }> = {
    'c2c-skitour-track': { type: 'line', paint: { 'line-opacity': 0.8 } },
    'strava-hit': { type: 'line', paint: { 'line-opacity': 0 } },
    'osm-trail': { type: 'line', paint: {} },
    'osm-mtb': { type: 'line', paint: {} },
    'c2c-alpine-point': { type: 'circle', paint: {} },
    'route-selected': { type: 'line', paint: {} },
  };
  const map = {
    on: () => undefined,
    getLayersOrder: () => Object.keys(layers),
    getLayer: (id: string) => layers[id],
    getPaintProperty: (id: string, p: string) => layers[id].paint[p],
    setPaintProperty: (id: string, p: string, v: unknown) => (layers[id].paint[p] = v),
  };
  return { map: map as unknown as maplibregl.Map, layers };
}

describe('tracce attenuate', () => {
  it('attenua le altre tracce, non i sentieri né quella scelta', () => {
    expect(['mytracks-tracks', 'osm-mtb', 'skitour-fr-name'].every(isDimmable)).toBe(true);
    expect(['osm-trail', 'route-selected', 'strava-activities-selected', 'shared-track-line', 'c2c-outings'].some(isDimmable)).toBe(false);
  });

  it('torna com’era solo quando nessuna scheda lo chiede più', () => {
    const { map, layers } = fakeMap();
    const a = {};
    const b = {};
    dimTracks(map, a, true);
    dimTracks(map, b, true);
    expect(layers['c2c-skitour-track'].paint['line-opacity']).toBeCloseTo(0.8 * DIM);
    expect(layers['c2c-alpine-point'].paint['circle-opacity']).toBe(0);
    expect(layers['c2c-alpine-point'].paint['circle-stroke-opacity']).toBe(0);
    expect(layers['strava-hit'].paint['line-opacity']).toBe(0);
    expect(layers['osm-trail'].paint['line-opacity']).toBeUndefined();
    expect(layers['osm-mtb'].paint['line-opacity']).toBe(DIM);
    dimTracks(map, a, false);
    expect(layers['c2c-skitour-track'].paint['line-opacity']).toBeCloseTo(0.8 * DIM);
    dimTracks(map, b, false);
    expect(layers['c2c-skitour-track'].paint['line-opacity']).toBe(0.8);
    expect(layers['osm-mtb'].paint['line-opacity']).toBeUndefined();
  });
});
