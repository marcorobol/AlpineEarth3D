import { describe, expect, it } from 'vitest';
import { alpineFacts, alpineLayers, ALPINE_LAYER_IDS } from '../src/map/alpine';
import { C2C_ALPINE_ARCHIVE } from '../src/config/skitourFr';
import { DEM_ARCHIVES } from '../worker/dem';

describe('alpine', () => {
  it('facts: short rows, no invented values', () => {
    expect(alpineFacts({ id: 1, emax: 4478, dup: 1200, ori: 'N NE', global_rating: 'D', rock_free_rating: '5c', engagement_rating: 'IV', risk_rating: 'X2', q: 'draft' })).toEqual([
      'Quota 4478 m · D+ 1200 m · N, NE',
      'D · roccia 5c',
      'impegno IV · X2',
      'Scheda in bozza su Camptocamp',
    ]);
    expect(alpineFacts({ id: 2 })).toEqual(['Difficoltà non indicata']);
  });
  it('layers: ids match the exported list, visibility follows the flag', () => {
    expect(alpineLayers(true).map((l) => l.id)).toEqual([...ALPINE_LAYER_IDS]);
    for (const l of alpineLayers(false)) expect(l.layout?.visibility).toBe('none');
  });
  it('archive is served by the worker', () => expect(DEM_ARCHIVES).toContain(C2C_ALPINE_ARCHIVE));
});
