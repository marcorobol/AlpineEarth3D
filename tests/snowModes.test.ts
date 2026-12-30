import { describe, expect, it } from 'vitest';
import { band, FRESH_CM, paintBox, SNOW_SCALE } from '../src/weather/snow';

describe('neve al suolo e fresca', () => {
  it('fasce di colore, trasparente sotto la prima soglia e senza dato', () => {
    expect([0, 0.5, 4.9, 5, 500, NaN].map((cm) => band(cm, FRESH_CM))).toEqual([-1, 0, 1, 2, 6, -1]);
  });

  it('riquadro in Mercatore: nord in alto, colori dove c’è neve', () => {
    const r = paintBox([10, 45, 12, 47], 20, (lat) => (lat > 46 ? 30 : 0), FRESH_CM);
    expect(r.height).toBeGreaterThan(20);
    expect([...r.data.slice(0, 3)]).toEqual(SNOW_SCALE[4]);
    expect(r.data[r.data.length - 1]).toBe(0);
  });
});
