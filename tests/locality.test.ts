import { describe, expect, it } from 'vitest';
import { effectiveStepM, finestSource } from '../src/map/mapterhornCoverage';
import { pickLocality, type NamedPoint } from '../src/map/locality';
import { toResult } from '../src/search/photon';

const canazei: NamedPoint = { name: 'Canazei', kind: 'village', lng: 11.77, lat: 46.4766 };
const alba: NamedPoint = { name: 'Alba', kind: 'hamlet', lng: 11.787, lat: 46.4705 };
const pizBoe: NamedPoint = { name: 'Piz Boè', kind: 'peak', lng: 11.8283, lat: 46.5089, ele: 3152 };
const pordoi: NamedPoint = { name: 'Passo Pordoi', kind: 'saddle', lng: 11.8126, lat: 46.4877, ele: 2239 };

describe('pickLocality', () => {
  it('names the village when the view centre is inside it', () => {
    expect(pickLocality(11.7705, 46.477, [canazei, alba, pizBoe])).toEqual({ name: 'Canazei', meta: 'Paese' });
  });

  it('prefers the small hamlet you are in over the bigger village nearby', () => {
    expect(pickLocality(11.7868, 46.4707, [canazei, alba])?.name).toBe('Alba');
  });

  it('names a summit with its height when centred on it', () => {
    expect(pickLocality(11.8285, 46.5087, [pizBoe, pordoi])).toEqual({ name: 'Piz Boè', meta: 'Cima, 3152 m' });
  });

  it('outside every radius gives the nearest named place with its distance', () => {
    const r = pickLocality(11.82, 46.495, [pizBoe, pordoi, canazei]);
    expect(r?.name).toBe('Passo Pordoi');
    expect(r?.meta).toMatch(/^a \d.*, passo, 2239 m$/);
  });

  it('returns null when nothing is within reach', () => {
    expect(pickLocality(12.5, 47, [canazei])).toBeNull();
  });
});

describe('Photon result', () => {
  it('maps a peak to a readable line and a close zoom', () => {
    const r = toResult({
      geometry: { coordinates: [11.8283, 46.5089] },
      properties: { name: 'Piz Boè', osm_key: 'natural', osm_value: 'peak', county: 'Provincia di Trento', country: 'Italia' },
    });
    expect(r).toEqual({ name: 'Piz Boè', detail: 'Cima, Provincia di Trento', center: [11.8283, 46.5089], zoom: 14 });
  });

  it('skips unnamed features', () => {
    expect(toResult({ geometry: { coordinates: [0, 0] }, properties: {} })).toBeNull();
  });
});

describe('passo Mapterhorn', () => {
  const cat = new Map([
    ['ittrentino', { source: 'ittrentino', name: 'LiDAR PAT', resolution: 5 }],
    ['tinitaly', { source: 'tinitaly', name: 'TINITALY', resolution: 10 }],
    ['glo30', { source: 'glo30', name: 'COPERNICUS GLO-30', resolution: 30 }],
  ]);
  it('picks the finest source covering the point, ignoring unknown ids', () => {
    expect(finestSource(['glo30', 'tinitaly', 'ittrentino', 'sconosciuta'], cat)?.source).toBe('ittrentino');
    expect(finestSource(['glo30'], cat)?.resolution).toBe(30);
    expect(finestSource([], cat)).toBeNull();
  });
  it('uses the tile pixel when the available tile is coarser than the source', () => {
    // z15, 512 px a 46,5° ≈ 1,64 m: vale il dato da 5 m.
    expect(effectiveStepM(5, 15, 512, 46.5)).toBe(5);
    // z10 ≈ 52,6 m: la tessera è più grossolana del dato.
    expect(effectiveStepM(5, 10, 512, 46.5)).toBeCloseTo(52.6, 1);
    expect(effectiveStepM(2.5, null, 512, 46.5)).toBe(2.5);
  });
});
