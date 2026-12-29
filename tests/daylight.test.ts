import { describe, expect, it } from 'vitest';
import { daylightGradient, LIGHT_COLORS, lightAt } from '../src/weather/daylight';

describe('giorno e notte sul cursore', () => {
  it('a Trento in dicembre: mezzogiorno è giorno, mezzanotte è notte', () => {
    expect(lightAt(new Date('2026-12-30T11:00:00Z'), 46.07, 11.12)).toBe('giorno');
    expect(lightAt(new Date('2026-12-30T23:00:00Z'), 46.07, 11.12)).toBe('notte');
  });

  it('un giorno intero: notte, crepuscolo, giorno, crepuscolo, notte', () => {
    const g = daylightGradient(new Date('2026-12-29T23:00:00Z'), new Date('2026-12-30T22:00:00Z'), 46.07, 11.12);
    const order = [...g.matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]).filter((c, i, a) => c !== a[i - 1]);
    const { notte, crepuscolo, giorno } = LIGHT_COLORS;
    expect(order).toEqual([notte, crepuscolo, giorno, crepuscolo, notte]);
  });
});
