import { describe, expect, it } from 'vitest';
import { SKI_COLORS, skiGradeColor } from '../src/map/skitours';

describe('colore della difficoltà sciistica', () => {
  it('usa la stessa classe e gli stessi colori dei bollini sulla mappa', () => {
    for (let n = 1; n <= 5; n++) expect(skiGradeColor(`${n}.2`)).toBe(SKI_COLORS[n]);
    expect(skiGradeColor('')).toBe(SKI_COLORS[0]);
    expect(skiGradeColor('n.d.')).toBe(SKI_COLORS[0]);
  });
});
