import { describe, expect, it } from 'vitest';
import { decodeTerrarium, demLevelForZoom, inBounds, lonLatToTile, tilePixelSizeM } from '../src/lib/geo';

describe('geo', () => {
  it('lonLatToTile matches tiles fetched during endpoint verification (Sella)', () => {
    // Valori usati nelle richieste reali del 2026-12-05 (SOURCES.md).
    expect(lonLatToTile(11.7763, 46.5097, 15)).toEqual({ x: 17455, y: 11590, z: 15 });
    expect(lonLatToTile(11.7763, 46.5097, 10)).toEqual({ x: 545, y: 362, z: 10 });
  });

  it('tilePixelSizeM at z15/512 px around 46.5°N is ~1.64 m', () => {
    expect(tilePixelSizeM(15, 512, 46.5)).toBeCloseTo(1.644, 2);
    expect(tilePixelSizeM(0, 256, 0)).toBeCloseTo(156543.03, 1);
  });

  it('decodes terrarium', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    // 3151 m (Piz Boè ~3152) => r=140, g=79, b=0
    expect(decodeTerrarium(140, 79, 0)).toBe(3151);
  });

  it('caps DEM level at maxzoom', () => {
    expect(demLevelForZoom(17.4, 15)).toBe(15);
    expect(demLevelForZoom(12.9, 15)).toBe(12);
    expect(demLevelForZoom(-1, 15)).toBe(0);
  });

  it('inBounds', () => {
    expect(inBounds(11.77, 46.5, [10, 46, 12, 47])).toBe(true);
    expect(inBounds(13, 46.5, [10, 46, 12, 47])).toBe(false);
  });
});
