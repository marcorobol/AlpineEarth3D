import { describe, expect, it } from 'vitest';
import { CLASS, snowShare, WEATHER_COLORS, WEATHER_RGBA, weatherClass, wetBulb } from '../src/weather/significant';

const dry = { rain: 0, cloud: 0, snow: NaN, code: NaN };

describe('tempo significativo', () => {
  it('asciutto: la fascia di nuvolosità', () => {
    expect([0, 55, 100].map((cloud) => weatherClass({ ...dry, cloud }))).toEqual([0, 5, 9]);
    expect(weatherClass({ ...dry, cloud: NaN })).toBeNaN();
  });

  it('pioggia, mista e neve dalla parte nevosa, con l’intensità', () => {
    expect([0.5, 2, 6].map((rain) => weatherClass({ ...dry, rain, snow: 0 }))).toEqual([CLASS.rain, CLASS.rain + 1, CLASS.rain + 2]);
    expect(weatherClass({ ...dry, rain: 2, snow: 1 })).toBe(CLASS.mixed + 1);
    expect(weatherClass({ ...dry, rain: 0.5, snow: 0.5 })).toBe(CLASS.snow);
    expect(weatherClass({ ...dry, rain: 0.5, code: 73 })).toBe(CLASS.snow);
  });

  it('nebbia, gelicidio e temporale dal codice; ogni categoria ha un colore', () => {
    expect([45, 48].map((code) => weatherClass({ ...dry, code, cloud: 100 }))).toEqual([CLASS.fog, CLASS.freezingFog]);
    expect(weatherClass({ ...dry, rain: 2, code: 66 })).toBe(CLASS.ice);
    expect(weatherClass({ ...dry, rain: 9, code: 99 })).toBe(CLASS.storm + 1);
    expect(WEATHER_COLORS).toHaveLength(CLASS.lowCloud + 1);
    // Sereno trasparente, nuvole a velo, fenomeni quasi pieni.
    expect([0, 1, 9, CLASS.rain].map((c) => WEATHER_RGBA[c][3])).toEqual([0, 0.16, 0.58, 0.86]);
  });
});

describe('neve stimata', () => {
  it('bulbo umido: con aria secca nevica anche sopra lo zero', () => {
    expect(wetBulb(20, 50)).toBeCloseTo(13.7, 1);
    expect([snowShare(-3, 90), snowShare(5, 95)]).toEqual([1, 0]);
    expect(snowShare(2, 40)).toBe(1);
    expect(snowShare(1.6, 95)).toBeGreaterThan(0.2);
    expect(snowShare(1.6, 95)).toBeLessThan(0.8);
  });
});

describe('nubi basse e temporali stimati', () => {
  const dryCell = { rain: 0, cloud: 100, snow: NaN, code: NaN };

  it('cella asciutta con nuvole basse; temporale da CAPE e pioggia solo senza codice del tempo', () => {
    expect(weatherClass({ ...dryCell, low: 90 })).toBe(CLASS.lowCloud);
    expect(weatherClass({ ...dryCell, low: 40 })).toBe(9);
    expect(weatherClass({ ...dryCell, rain: 3, low: 90, cape: 800 })).toBe(CLASS.storm);
    expect(weatherClass({ ...dryCell, rain: 3, code: 61, cape: 800 })).toBe(CLASS.rain + 1);
    expect(weatherClass({ ...dryCell, rain: 0.3, cape: 800 })).toBe(CLASS.rain);
  });
});
