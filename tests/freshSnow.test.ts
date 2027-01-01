import { describe, expect, it } from 'vitest';
import { snowRamp, totalCm } from '../src/weather/freshSnow';

describe('neve nuova sul terreno', () => {
  it('sfuma tra 100 m sotto e 100 m sopra la quota neve', () => {
    expect([800, 900, 1000, 1100, 1500].map((z) => snowRamp(z, 1000))).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('somma le ore decidendo ognuna con la sua quota neve', () => {
    const hours = [{ rain: 4, snow: 4, snowline: 800 }, { rain: 6, snow: 0, snowline: 2000 }, { rain: 2, snow: 1, snowline: NaN }];
    expect(totalCm(1500, hours)).toBe(5);
    expect(totalCm(2500, hours)).toBe(11);
    expect(totalCm(NaN, hours)).toBeNaN();
    expect(totalCm(1500, [{ rain: NaN, snow: NaN, snowline: NaN }])).toBeNaN();
  });
});
