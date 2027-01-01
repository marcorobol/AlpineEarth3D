import { describe, expect, it } from 'vitest';
import { band, pixelSpeed } from '../src/weather/windFlow';

describe('scie del vento', () => {
  it('sceglie la fascia di colore dall’ultima soglia superata', () => {
    const breaks = [0, 10, 20, 30, 50, 70, 100];
    expect([0, 9.9, 10, 49, 100, 200].map((k) => band(k, breaks))).toEqual([0, 0, 1, 3, 6, 6]);
  });

  it('corre di più con più vento, fino a un limite; con la calma sta ferma', () => {
    expect(pixelSpeed(0.5)).toBe(0);
    expect(pixelSpeed(40)).toBeGreaterThan(pixelSpeed(10));
    expect(pixelSpeed(300)).toBe(120);
  });
});
