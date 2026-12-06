import { describe, expect, it } from 'vitest';
import { formatMapLibreHash, horizontalFov, maplibreRange, maplibreZoom, parseMapLibreHash } from '../src/cesium/camera';

describe('camera MapLibre ↔ Cesium', () => {
  it('legge e riscrive l’hash di MapLibre', () => {
    const v = parseMapLibreHash('#16.6/46.4975/11.8095/40/66')!;
    expect(v).toEqual({ zoom: 16.6, lat: 46.4975, lng: 11.8095, bearing: 40, pitch: 66 });
    expect(formatMapLibreHash(v)).toBe('#16.60/46.49750/11.80950/40/66');
    expect(parseMapLibreHash('#abc')).toBeNull();
    expect(parseMapLibreHash('#12/46.5/11.8')).toMatchObject({ bearing: 0, pitch: 0 });
  });

  it('distanza e zoom sono inversi; a z0 equatore la scala è 78 km/px', () => {
    const d = maplibreRange(16.6, 46.5, 900);
    expect(maplibreZoom(d, 46.5, 900)).toBeCloseTo(16.6, 9);
    // 900 px, fov 36,87° → distanza = 450 px / tan(18,43°) = 1350 px
    expect(maplibreRange(0, 0, 900) / (40075016.686 / 512)).toBeCloseTo(1350, 0);
  });

  it('fov orizzontale da verticale', () => {
    expect(horizontalFov(36.8699, 1)).toBeCloseTo(36.8699, 3);
    expect(horizontalFov(36.8699, 1.6)).toBeCloseTo(56.14, 1);
  });
});
