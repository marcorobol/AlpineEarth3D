import { describe, expect, it } from 'vitest';
import { HOUR_PX, nearestIndex, xOf } from '../src/weather/timeline';

const hour = 3_600_000;

describe('timeline delle ore', () => {
  it('posizione proporzionale al tempo, ora più vicina anche con passi di 3 ore', () => {
    const times = [0, 1, 2, 5, 8].map((t) => t * hour);
    expect(xOf(times[3], times[0])).toBe(5 * HOUR_PX);
    expect([-1, 0.4, 3.4, 3.6, 7, 99].map((t) => nearestIndex(times, t * hour))).toEqual([0, 0, 2, 3, 4, 4]);
  });
});
