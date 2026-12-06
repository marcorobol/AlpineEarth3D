import { describe, expect, it } from 'vitest';
import { HD_DEM, IMAGERY, IMAGERY_SETS, MAPTERHORN, SEASONS, imageryById } from '../src/config/sources';
import { buildStyle, HILLSHADE_LAYER_ID, imageryLayerId } from '../src/map/style';

const set = IMAGERY_SETS.find((s) => s.id === 'recenti')!;
const style = (terrain: 'hd' | 'mapterhorn', exaggeration = 1) =>
  buildStyle({ terrain, imagerySet: set, hillshade: true, exaggeration });

describe('buildStyle', () => {
  it('passes the chosen vertical exaggeration to the terrain (default 1 = real)', () => {
    expect(style('hd').terrain).toEqual({ source: 'dem-terrain', exaggeration: 1 });
    expect(style('hd', 2.5).terrain?.exaggeration).toBe(2.5);
  });

  it('HD terrain uses the fused protocol with 256 px Terrarium tiles up to z18', () => {
    expect(style('hd').sources['dem-terrain']).toMatchObject({
      type: 'raster-dem', tiles: ['hddem://{z}/{x}/{y}'], tileSize: 256, maxzoom: HD_DEM.maxzoom, encoding: 'terrarium',
    });
  });

  it('Mapterhorn terrain keeps the measured maxzoom 15 and 512 px tiles', () => {
    expect(style('mapterhorn').sources['dem-terrain']).toMatchObject({ type: 'raster-dem', tileSize: 512, maxzoom: MAPTERHORN.maxzoom });
  });

  it('draws Sentinel-2 below Trentino, Trentino below Alto Adige, hillshade on top', () => {
    const ids = style('hd').layers.map((l) => l.id);
    const s2 = ids.indexOf(imageryLayerId('s2cloudless-2024'));
    const tn = ids.indexOf(imageryLayerId('tn-2015'));
    for (const bz of IMAGERY.filter((s) => s.id.startsWith('bz-'))) expect(ids.indexOf(imageryLayerId(bz.id))).toBeGreaterThan(tn);
    expect(s2).toBeLessThan(tn);
    expect(ids.at(-1)).toBe(HILLSHADE_LAYER_ID);
  });

  it('only the layers of the chosen set are visible', () => {
    const vis = (id: string) => style('hd').layers.find((l) => l.id === imageryLayerId(id))?.layout;
    expect(vis('bz-2023')).toMatchObject({ visibility: 'visible' });
    expect(vis('bz-2020')).toMatchObject({ visibility: 'none' });
  });
});

describe('source catalogue', () => {
  it('every source has attribution, https license URL and a verification date', () => {
    for (const s of [MAPTERHORN, ...IMAGERY]) {
      expect(s.attribution.length).toBeGreaterThan(0);
      expect(s.licenseUrl).toMatch(/^https:\/\//);
      expect(s.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('unique ids; tile URLs are https or the local PAT proxy', () => {
    const ids = IMAGERY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of IMAGERY) for (const t of s.tiles) expect(t).toMatch(/^(https:\/\/|patmask:\/\/\/proxy\/)/);
  });

  it('every set references existing sources and ends with its primary source', () => {
    for (const s of IMAGERY_SETS) {
      for (const id of s.layers) expect(() => imageryById(id)).not.toThrow();
      expect(s.layers.at(-1)).toBe(s.primary);
    }
  });

  it('seasons are claimed only when documented: no winter or spring source yet', () => {
    expect(SEASONS.map((s) => s.id)).toContain('inverno');
    expect(IMAGERY.some((s) => s.season === 'inverno' || s.season === 'primavera')).toBe(false);
    expect(imageryById('bz-2015').season).toBe('estate-autunno');
  });
});
