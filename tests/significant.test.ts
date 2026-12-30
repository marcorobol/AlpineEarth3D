import { describe, expect, it } from 'vitest';
import { CLASS, WEATHER_COLORS, weatherClass } from '../src/weather/significant';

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
    expect(WEATHER_COLORS).toHaveLength(CLASS.storm + 2);
  });
});
