import { describe, expect, it, vi } from 'vitest';
import { IMAGERY_SETS, setAvailableIn, type Bounds } from '../src/config/sources';

const around = (lng: number, lat: number, d = 0.05): Bounds => [lng - d, lat - d, lng + d, lat + d];
const listed = (view: Bounds) => IMAGERY_SETS.filter((s) => setAvailableIn(s, view)).map((s) => s.id);

describe('photo sets offered for the area in view', () => {
  it('Val Gardena: Alto Adige archive and AGEA pass the quick filter', () => {
    // Il riquadro del Trentino arriva a 46,58° N: qui lo esclude solo il controllo sulle tessere.
    expect(listed(around(11.76, 46.56))).toEqual(expect.arrayContaining(['recenti', 'agea', 'bz-2020', 'bz-1982', 's2']));
  });

  it('Bolzano city, north of the Trentino box: no Trentino 2015', () => {
    expect(listed(around(11.35, 46.75, 0.02))).not.toContain('tn-2015');
  });

  it('Trento: Trentino 2015 and AGEA, no Alto Adige years', () => {
    const ids = listed(around(11.12, 46.07));
    expect(ids).toContain('tn-2015');
    expect(ids.some((id) => id.startsWith('bz-'))).toBe(false);
  });

  it('Yosemite: only the worldwide sets', () => {
    // Sentinel-2 di un giorno c'è solo con il Worker configurato, Esri solo con la chiave (.env.local)
    expect(listed(around(-119.53, 37.75)).filter((id) => id !== 's2-recent' && id !== 'esri')).toEqual(['recenti', 's2', 'rilievo']);
  });

  it('with the Esri key: Esri World Imagery is a set of its own, offered everywhere', async () => {
    vi.stubEnv('VITE_ESRI_API_KEY', 'chiave-di-prova');
    vi.resetModules();
    const m = await import('../src/config/sources');
    const esri = m.IMAGERY_SETS.find((s) => s.id === 'esri')!;
    expect(esri).toMatchObject({ primary: m.ESRI_WORLD_ID, group: 'satellite' });
    for (const view of [around(11.8, 46.5), around(-119.53, 37.75), around(19.88, 69.48)]) expect(m.setAvailableIn(esri, view)).toBe(true);
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('neighbouring countries have a set of their own: Bavaria at Garmisch, Switzerland at St. Moritz', () => {
    expect(listed(around(11.1, 47.49))).toContain('de-by-dop');
    expect(listed(around(9.84, 46.5))).toContain('ch-swissimage');
    expect(listed(around(11.12, 46.07))).not.toContain('de-by-dop');
  });

  it('order: best first, then the archive, then satellite, relief last', () => {
    const rank = { migliore: 0, archivio: 1, satellite: 2, rilievo: 3 };
    const groups = IMAGERY_SETS.map((s) => rank[s.group]);
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
  });
});
