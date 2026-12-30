import { describe, expect, it } from 'vitest';
import { coveredHours, freshText } from '../src/weather/snow';

const at = (h: number) => new Date(Date.UTC(2026, 11, 30) + h * 3_600_000);

describe('neve fresca: ore sommate', () => {
  it('al più 48, e meno se il modello finisce prima', () => {
    expect(coveredHours(at(0), at(72))).toBe(48);
    expect(coveredHours(at(40), at(53))).toBe(13);
    expect(coveredHours(at(60), at(53))).toBe(0);
  });
  it('lo dice quando non sono 48', () => {
    expect(freshText(48, 'circa 5 cm')).toBe('Neve fresca al centro nelle 48 h seguenti: circa 5 cm');
    expect(freshText(13, 'circa 5 cm')).toContain('in 13 h, non 48');
    expect(freshText(0, 'x')).toContain('nessuna neve da sommare');
  });
});
