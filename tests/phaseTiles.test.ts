import { describe, expect, it } from 'vitest';
import { CLASS, WEATHER_COLORS } from '../src/weather/significant';
import { dotKind, DOTS, lattice, paint, rgba, shareAt, smoothCode, wetRain, type PhaseField } from '../src/weather/phaseTiles';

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
  it('nebbia e nubi basse sono puntini, e il fondo resta la precipitazione', () => {
    expect([dotKind(45, 0), dotKind(48, 0), dotKind(NaN, 90), dotKind(3, 50)]).toEqual(['fog', 'freezing', 'low', null]);
    expect(new Set(Object.values(DOTS).map((d) => d.fill)).size).toBe(3);
    expect(colorOf(field({ low: () => 100 }), 2000)).toEqual(WEATHER_COLORS[CLASS.snow]);
  });
  it('il reticolo continua da una tessera alla vicina', () => {
    const inWorld = (originX: number) => lattice(originX, 0, 512, 26).map(([x, y]) => `${(x + originX).toFixed(3)},${y.toFixed(3)}`);
    // I punti a cavallo del bordo li disegnano entrambe.
    const left = inWorld(0).filter((p) => Math.abs(Number(p.split(',')[0]) - 512) < 13);
    expect(left.length).toBeGreaterThan(0);
    for (const p of left) expect(inWorld(512)).toContain(p);
  });
});

describe('colori per la scheda grafica', () => {
  it('legge esadecimali e rgba', () => {
    expect(rgba('#ffffff')).toEqual([1, 1, 1, 1]);
    expect(rgba('rgba(255, 0, 0, 0.8)')).toEqual([1, 0, 0, 0.8]);
  });
});
