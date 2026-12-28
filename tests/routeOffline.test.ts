import { describe, expect, it } from 'vitest';
import { routeBox } from '../src/offline/route';

describe('mappa offline di un percorso', () => {
  it('riquadro di tutti i rami con un margine', () => {
    const [w, s, e, n] = routeBox([[[11, 46], [11.02, 46.01]], [[11.03, 45.99]]], 1113.2);
    expect(s).toBeCloseTo(45.98, 4);
    expect(n).toBeCloseTo(46.02, 4);
    expect(w).toBeLessThan(10.99);
    expect(e).toBeGreaterThan(11.04);
  });
});
