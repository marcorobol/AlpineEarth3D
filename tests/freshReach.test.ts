import { describe, expect, it } from 'vitest';
import { freshReach } from '../src/weather/snow';

const hours = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 30) + i * 3_600_000));

describe('«Neve 48 h»: ore che si possono scegliere', () => {
  it('si ferma 48 ore prima della fine del modello', () => {
    expect(freshReach(hours(61))).toBe(13);
    expect(freshReach(hours(49))).toBe(1);
  });
  it('nessuna se il modello è più corto', () => {
    expect(freshReach(hours(34))).toBe(0);
    expect(freshReach([])).toBe(0);
  });
});
