import { describe, expect, it } from 'vitest';
import { describeSource, pickSource } from '../src/map/terrainCoverage';

describe('Mapterhorn coverage', () => {
  it('names the finest source at a point, GLO-30 only as background', () => {
    expect(pickSource(['glo30', 'ittrentino'])).toMatchObject({ id: 'ittrentino', info: { resolutionM: 5 } });
    expect(pickSource(['tinitaly', 'glo30'])?.info?.label).toBe('TINITALY (INGV)');
    expect(pickSource(['glo30', 'swissalti3d', 'itlombardia'])?.id).toBe('swissalti3d');
    expect(pickSource([])).toBeNull();
  });

  it('unknown sources keep their id; French LiDAR HD tiles are grouped', () => {
    expect(pickSource(['xyz'])).toEqual({ id: 'xyz', info: null });
    expect(describeSource('frhd2154c')).toEqual({ label: 'LiDAR HD Francia (IGN)', resolutionM: 0.5 });
  });
});
