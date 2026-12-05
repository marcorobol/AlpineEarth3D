import { describe, expect, it } from 'vitest';
import { IMAGERY, MAPTERHORN } from '../src/config/sources';
import { buildStyle, HILLSHADE_LAYER_ID, imageryLayerId } from '../src/map/style';

const style = buildStyle({ terrain: MAPTERHORN, imagery: IMAGERY, visibleImagery: ['bz-2023'], hillshade: true });

describe('buildStyle', () => {
  it('uses terrain without exaggeration', () => {
    expect(style.terrain).toEqual({ source: 'dem-terrain', exaggeration: 1 });
  });

  it('configures Mapterhorn as terrarium raster-dem with measured maxzoom', () => {
    const s = style.sources['dem-terrain'];
    expect(s).toMatchObject({ type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 15 });
  });

  it('puts fallback imagery below official orthophotos and hillshade on top', () => {
    const ids = style.layers.map((l) => l.id);
    const fallback = ids.indexOf(imageryLayerId('s2cloudless-2024'));
    const ortho = ids.indexOf(imageryLayerId('bz-2023'));
    expect(fallback).toBeGreaterThan(0);
    expect(fallback).toBeLessThan(ortho);
    expect(ids.at(-1)).toBe(HILLSHADE_LAYER_ID);
    // BZ (trasparente fuori provincia) sopra TN 2015
    expect(ids.indexOf(imageryLayerId('tn-2015'))).toBeLessThan(ortho);
    expect(ids.indexOf(imageryLayerId('tn-2015'))).toBeGreaterThan(fallback);
  });

  it('applies initial visibility', () => {
    const vis = (id: string) => style.layers.find((l) => l.id === imageryLayerId(id))?.layout;
    expect(vis('bz-2023')).toMatchObject({ visibility: 'visible' });
    expect(vis('tn-2015')).toMatchObject({ visibility: 'none' });
  });
});

describe('source catalogue', () => {
  it('every source has attribution, license URL and verification date', () => {
    for (const s of [MAPTERHORN, ...IMAGERY]) {
      expect(s.attribution.length).toBeGreaterThan(0);
      expect(s.licenseUrl).toMatch(/^https:\/\//);
      expect(s.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('only real imagery, unique ids, https or local-proxy tile URLs', () => {
    const ids = IMAGERY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of IMAGERY) {
      expect(s.imageryType).toBe('real');
      for (const t of s.tiles) expect(t).toMatch(/^(https:\/\/|patmask:\/\/\/proxy\/)/);
    }
  });
});
