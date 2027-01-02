import { describe, expect, it } from 'vitest';
import { blendValues } from '../src/weather/tween';

describe('passaggi tra due ore', () => {
  it('sfuma le quantità, tiene il codice dell’ora vicina e i dati che ci sono', () => {
    const a = new Map([['precipitation', Float32Array.of(0, 2, NaN)], ['weather_code', Float32Array.of(3, 3, 3)]]);
    const b = new Map([['precipitation', Float32Array.of(4, 2, 1)], ['weather_code', Float32Array.of(61, 61, 61)]]);
    expect([...blendValues(a, b, 0.25).get('precipitation')!]).toEqual([1, 2, 1]);
    expect(blendValues(a, b, 0.25).get('weather_code')![0]).toBe(3);
    expect(blendValues(a, b, 0.75).get('weather_code')![0]).toBe(61);
  });
});
