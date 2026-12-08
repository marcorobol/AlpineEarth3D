import { describe, expect, it } from 'vitest';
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
    // Satellite del giorno c'è solo con il Worker configurato (.env.local)
    expect(listed(around(-119.53, 37.75)).filter((id) => id !== 's2-recent')).toEqual(['recenti', 's2', 'rilievo']);
  });

  it('order: best first, then the archive, then satellite, relief last', () => {
    const rank = { migliore: 0, archivio: 1, satellite: 2, rilievo: 3 };
    const groups = IMAGERY_SETS.map((s) => rank[s.group]);
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
  });
});
