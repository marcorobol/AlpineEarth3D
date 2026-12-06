import { describe, expect, it } from 'vitest';
import { accuracyCircle, geolocationErrorText } from '../src/map/myLocation';

describe('accuracyCircle', () => {
  it('is a closed ring with the requested radius', () => {
    const lng = 11.8;
    const lat = 46.5;
    const ring = accuracyCircle(lng, lat, 100, 32).coordinates[0];
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[32]);
    const toM = ([x, y]: [number, number]) =>
      Math.hypot((x - lng) * 111_195 * Math.cos((lat * Math.PI) / 180), (y - lat) * 111_195);
    for (const p of ring) expect(toM(p as [number, number])).toBeCloseTo(100, 0);
  });
});

describe('geolocationErrorText', () => {
  it('explains each error code', () => {
    expect(geolocationErrorText(1)).toMatch(/Permesso negato/);
    expect(geolocationErrorText(2)).toMatch(/non riesce/);
    expect(geolocationErrorText(3)).toMatch(/in tempo/);
  });
});
