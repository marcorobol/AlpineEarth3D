import { describe, expect, it } from 'vitest';
import { ASPECT_SECTORS, aspectSector, colorizeAspect } from '../src/dem/aspect';

/** Piano inclinato n×n con margine 1: quota in funzione di colonna e riga. */
const plane = (n: number, f: (x: number, y: number) => number): Float32Array => Float32Array.from({ length: (n + 2) ** 2 }, (_, k) => f(k % (n + 2), Math.floor(k / (n + 2))));
const colorAt = (p: Float32Array): string => {
  const out = new Uint8ClampedArray(4 * 4);
  colorizeAspect(p, 2, 10, 0, out);
  return out[3] ? `#${[0, 1, 2].map((i) => out[i].toString(16).padStart(2, '0')).join('')}` : 'trasparente';
};

describe('esposizione', () => {
  it('il versante guarda dove scende', () => {
    // Le righe crescono verso sud: quota che cresce con la riga → scende verso nord.
    expect(colorAt(plane(2, (_, y) => y * 10))).toBe(ASPECT_SECTORS[0].color);
    expect(colorAt(plane(2, (_, y) => -y * 10))).toBe(ASPECT_SECTORS[4].color);
    expect(colorAt(plane(2, (x) => -x * 10))).toBe(ASPECT_SECTORS[2].color);
    expect(colorAt(plane(2, (x) => x * 10))).toBe(ASPECT_SECTORS[6].color);
  });

  it('piano o poco inclinato: trasparente; settori a cavallo del nord', () => {
    expect(colorAt(plane(2, () => 100))).toBe('trasparente');
    expect(colorAt(plane(2, (x) => x))).toBe('trasparente');
    expect([350, 10, -10, 100].map(aspectSector)).toEqual([0, 0, 0, 2]);
  });
});
