import { describe, expect, it } from 'vitest';
import { CLASS, WEATHER_COLORS } from '../src/weather/significant';
import { dotAt, paint, shareAt, smoothCode, wetRain, type PhaseField } from '../src/weather/phaseTiles';

const field = (over: Partial<PhaseField> = {}): PhaseField => ({ rain: () => 0.5, snow: () => 0, snowline: () => 1300, cloud: () => 100, low: () => NaN, code: () => NaN, cape: () => NaN, ...over });
const BOX = { minX: 1_250_000, minY: 5_800_000, maxX: 1_251_000, maxY: 5_801_000 };
const colorOf = (f: PhaseField, elevation: number): number[] => {
  const out = new Uint8ClampedArray(4 * 4 * 4);
  paint(f, new Float32Array(16).fill(elevation), BOX, 4, out);
  return [...out.slice(0, 3)];
};

describe('pioggia o neve sul terreno', () => {
  it('neve sopra la quota neve, pioggia sotto, mista vicino', () => {
    expect([1401, 1300, 1199].map((h) => shareAt(h, 1300))).toEqual([1, 0.5, 0]);
    expect(shareAt(2000, NaN)).toBeNaN();
    expect(colorOf(field(), 2000)).toEqual(WEATHER_COLORS[CLASS.snow]);
    expect(colorOf(field(), 800)).toEqual(WEATHER_COLORS[CLASS.rain]);
    expect(colorOf(field(), 1300)).toEqual(WEATHER_COLORS[CLASS.mixed]);
  });
  it('senza quota neve resta quello che dice il modello', () => {
    expect(colorOf(field({ snowline: () => NaN, snow: () => 0.5 }), 800)).toEqual(WEATHER_COLORS[CLASS.snow]);
  });
  it('il gelicidio del modello vale a ogni quota', () => {
    expect(colorOf(field({ code: () => 66 }), 2000)).toEqual(WEATHER_COLORS[CLASS.ice]);
  });
  it('il confine del bagnato sta a metà tra 0 e 0,1 mm', () => {
    expect(wetRain(0.06)).toBe(0.1);
    expect(wetRain(0.04)).toBe(0.04);
  });
  it('la nebbia si sfuma come presenza, gli altri codici restano della cella', () => {
    const at = (cell: number, fog: number) => smoothCode(() => cell, () => fog, () => 0)(46, 11);
    expect([at(3, 0.8), at(45, 0.2), at(61, 0.2)]).toEqual([45, 0, 61]);
  });
  it('nebbia e nubi basse sono puntini, e sotto resta la precipitazione', () => {
    const count = (code: number, low: number) => {
      let n = 0;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (dotAt(i, j, code, low)) n++;
      return n / 256;
    };
    expect(count(NaN, 90)).toBeGreaterThan(0.05);
    expect(count(NaN, 90)).toBeLessThan(0.15);
    expect(count(45, 0)).toBeGreaterThan(count(NaN, 90));
    expect(count(3, 50)).toBe(0);
    const out = new Uint8ClampedArray(16 * 16 * 4);
    paint(field({ low: () => 100 }), new Float32Array(256).fill(2000), BOX, 16, out);
    const colors = new Set(Array.from({ length: 256 }, (_, k) => String(out.slice(k * 4, k * 4 + 3))));
    expect(colors.size).toBe(2);
    expect(colors.has(String(WEATHER_COLORS[CLASS.snow]))).toBe(true);
  });
});
