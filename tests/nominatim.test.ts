import { afterEach, describe, expect, it, vi } from 'vitest';
import { nominatimToResult, nominatimUrl, searchNominatim } from '../src/search/nominatim';

const boe = {
  lat: '46.5089192',
  lon: '11.8282990',
  name: 'Piz Boè',
  category: 'natural',
  type: 'peak',
  address: { peak: 'Piz Boè', village: 'Canazei', county: 'Trento', country: 'Italia' },
};

describe('Nominatim fallback', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('URL: jsonv2, Italian names, non-binding box around the view', () => {
    const u = new URL(nominatimUrl('piz boè', [11.8, 46.5]));
    expect(u.searchParams.get('q')).toBe('piz boè');
    expect(u.searchParams.get('format')).toBe('jsonv2');
    expect(u.searchParams.get('accept-language')).toBe('it');
    expect(u.searchParams.get('viewbox')).toBe('9.800,48.500,13.800,44.500');
    expect(u.searchParams.get('bounded')).toBe('0');
  });

  it('maps a result like Photon: type label, place, zoom by type', () => {
    expect(nominatimToResult(boe)).toEqual({ name: 'Piz Boè', detail: 'Cima, Canazei, Trento', center: [11.828299, 46.5089192], zoom: 14 });
    expect(nominatimToResult({ lat: '45.9', lon: '6.86', display_name: 'Chamonix, Haute-Savoie, France', type: 'town', address: { town: 'Chamonix', country: 'France' } })).toMatchObject({
      name: 'Chamonix',
      detail: 'Paese, France',
    });
    expect(nominatimToResult({ lat: 'x', lon: '1', name: 'A' })).toBeNull();
    expect(nominatimToResult({ lat: '1', lon: '1' })).toBeNull();
  });

  it('searches once per call and at most one request per second', async () => {
    const calls: number[] = [];
    vi.stubGlobal('fetch', async () => {
      calls.push(Date.now());
      return new Response(JSON.stringify([boe]), { status: 200 });
    });
    const s = AbortSignal.timeout(5000);
    expect((await searchNominatim('boe', [11.8, 46.5], s))[0].name).toBe('Piz Boè');
    await searchNominatim('boe', [11.8, 46.5], s);
    expect(calls).toHaveLength(2);
    expect(calls[1] - calls[0]).toBeGreaterThanOrEqual(1000);
  });

  it('town and its boundary: one entry, typed by addresstype', async () => {
    const town = { lat: '42.70', lon: '9.45', name: 'Bastia', category: 'boundary', type: 'administrative', addresstype: 'city', address: { country: 'France', county: 'Haute-Corse' } };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify([town, { ...town, category: 'place', type: 'town', lat: '42.697' }, { ...town, lat: '43.7', lon: '10.9' }]), { status: 200 }));
    const r = await searchNominatim('bastia', [9.2, 42.5], AbortSignal.timeout(5000));
    expect(r).toHaveLength(2); // il terzo è un'altra Bastia, lontana
    expect(r[0]).toMatchObject({ name: 'Bastia', detail: 'Città, Haute-Corse, France', zoom: 12.5 });
  });

  it('HTTP errors are reported', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    await expect(searchNominatim('boe', [11.8, 46.5], AbortSignal.timeout(5000))).rejects.toThrow('429');
  });
});
