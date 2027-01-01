import { describe, expect, it } from 'vitest';
import { blend, correctionAt, depthAt, fitAt, isSnowPixel, type Measure } from '../src/weather/snowDepth';

const at = (altitude: number, snow: number, lng = 11.3): Measure => ({ lat: 46.5, lng, altitude, snow });

describe('neve al suolo dalle stazioni', () => {
  it('segue la quota', () => {
    const fit = fitAt(46.5, 11.3, [at(1500, 40), at(2000, 70), at(2500, 100)]);
    expect(depthAt(fit, 2000)).toBeCloseTo(70);
    expect(depthAt(fit, 2250)).toBeCloseTo(85);
    expect(depthAt(fit, 0)).toBe(0);
  });

  it('non stima lontano dalle stazioni, né con la neve che cala salendo', () => {
    expect(fitAt(46.5, 13, [at(2000, 70)])).toBeNull();
    const fit = fitAt(46.5, 11.3, [at(1500, 90), at(2500, 30)]);
    expect(depthAt(fit, 3000)).toBeCloseTo(60);
  });

  it('corregge il modello con le stazioni vicine e fa la media delle due stime', () => {
    // Il modello dà 40 cm dove ce ne sono 70: si aggiunge quasi tutta la differenza, meno lontano.
    const model = () => 40;
    const near = correctionAt(46.5, 11.3, [at(2000, 70), at(2000, 70), at(2000, 70)], model);
    expect(near).toBeCloseTo((3 * 30) / 3.3);
    expect(correctionAt(46.5, 13, [at(2000, 70)], model)).toBeLessThan(1);
    expect([blend(60, 80), blend(NaN, 80), blend(60, NaN), blend(60, -10)]).toEqual([70, 80, 60, 30]);
  });

  it('riconosce la neve nelle tessere del satellite, non le nuvole', () => {
    expect(isSnowPixel(110, 255, 120)).toBe(true);
    expect(isSnowPixel(255, 0, 90)).toBe(false);
    expect(isSnowPixel(0, 0, 0)).toBe(false);
  });
});
