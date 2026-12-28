import { describe, expect, it } from 'vitest';
import { clubRoutes, sacGrade } from '../src/map/clubSki';
import { isDimmable } from '../src/map/dimTracks';

describe('itinerari dei club alpini', () => {
  it('legge gli itinerari di un tratto e la difficoltà SAC', () => {
    expect(clubRoutes('[[200002,"Moos → Hohe Munde",4]]')).toEqual([{ id: 200002, name: 'Moos → Hohe Munde', diff: 4 }]);
    expect(clubRoutes('rotto')).toEqual([]);
    expect([0, 4, 18, 99].map(sacGrade)).toEqual(['', 'PD', 'EX', '']);
  });

  it('si attenuano con un itinerario scelto', () => {
    expect(isDimmable('skitour-club-track')).toBe(true);
  });
});
