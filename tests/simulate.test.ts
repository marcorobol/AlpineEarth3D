import { describe, expect, it } from 'vitest';
import { blockFactor, crop, roundHeights, simMargin, smooth } from '../src/dem/simulate';

describe('simulazione del terreno', () => {
  it('arrotonda le quote al passo, lasciando i NaN', () => {
    const e = new Float32Array([1234.56, 1234.54, NaN, -0.04]);
    roundHeights(e, 0.1);
    expect(e[0]).toBeCloseTo(1234.6, 3);
    expect(e[1]).toBeCloseTo(1234.5, 3);
    expect(e[2]).toBeNaN();
    expect(Math.abs(e[3])).toBeCloseTo(0, 5);
  });

  it('senza arrotondamento non cambia nulla', () => {
    const e = new Float32Array([1.234]);
    roundHeights(e, 0);
    expect(e[0]).toBeCloseTo(1.234, 5);
  });

  it('il fattore di blocco non scende sotto 1', () => {
    expect(blockFactor(0, 0.4)).toBe(1);
    expect(blockFactor(1.7, 0.42)).toBe(4);
    expect(blockFactor(1, 1.6)).toBe(1);
  });

  it('una rampa resta una rampa, un picco isolato si spiana', () => {
    const n = 16;
    const ramp = new Float32Array(n * n).map((_, i) => i % n);
    smooth(ramp, n, 4);
    // Lontano dai bordi il filtro simmetrico riproduce la rampa (anche con k pari).
    for (let x = 4; x < n - 4; x++) expect(ramp[5 * n + x]).toBeCloseTo(x, 4);
    const spike = new Float32Array(n * n);
    spike[8 * n + 8] = 16;
    smooth(spike, n, 4);
    expect(Math.max(...spike)).toBeLessThan(2);
  });

  it('esclude i NaN dalla media e li lascia dove sono', () => {
    const n = 4;
    const e = new Float32Array(n * n).fill(10);
    e[0] = NaN;
    smooth(e, n, 3);
    expect(e[0]).toBeNaN();
    expect(e[1]).toBeCloseTo(10, 5);
  });

  it('tessere vicine filtrate con margine combaciano col filtro sulla griglia intera', () => {
    const W = 40;
    const k = 4;
    const pad = simMargin(k);
    const f = (x: number, y: number) => Math.sin(x * 0.7) * 30 + Math.cos(y * 1.3) * 20 + ((x * 7 + y * 13) % 5);
    const whole = new Float32Array(W * W).map((_, i) => f(i % W, Math.floor(i / W)));
    smooth(whole, W, k);
    // Tessera 8×8 con origine (16, 16), letta con margine.
    const n = 8;
    const m = n + 2 * pad;
    const tile = new Float32Array(m * m).map((_, i) => f(16 - pad + (i % m), 16 - pad + Math.floor(i / m)));
    smooth(tile, m, k);
    const c = crop(tile, m, pad);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) expect(c[y * n + x]).toBeCloseTo(whole[(16 + y) * W + 16 + x], 3);
  });

  it('fattore 1: nessun cambiamento', () => {
    const e = new Float32Array([1, 2, 3, 4]);
    smooth(e, 2, 1);
    expect([...e]).toEqual([1, 2, 3, 4]);
    expect(simMargin(1)).toBe(0);
  });
});
