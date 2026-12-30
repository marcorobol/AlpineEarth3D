import { describe, expect, it } from 'vitest';
import { FRESH_HOURS, freshReach } from '../src/weather/snow';

const hours = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 30) + i * 3_600_000));

describe('neve fresca: ore che si possono scegliere', () => {
  it('si ferma 24 ore prima della fine del modello', () => {
    expect(FRESH_HOURS).toBe(24);
    expect(freshReach(hours(61))).toBe(37);
    expect(freshReach(hours(34))).toBe(10);
  });
  it('nessuna se il modello è più corto', () => {
    expect(freshReach(hours(24))).toBe(0);
    expect(freshReach([])).toBe(0);
  });
});
