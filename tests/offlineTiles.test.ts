import { describe, expect, it } from 'vitest';
import { countTiles, expandTemplate, intersectBox, lngLatToTile, MIN_DOWNLOAD_ZOOM, tileJobs, viewFootprint, zoomsFor, type DownloadSource } from '../src/offline/tiles';

const src = (o: Partial<DownloadSource> = {}): DownloadSource => ({ id: 'a', kind: 'url', template: 'https://x/{z}/{x}/{y}.jpg', minzoom: 0, maxzoom: 19, tileSize: 256, ...o });

describe('zone download tiles', () => {
  it('lon/lat to tile matches the XYZ scheme', () => {
    expect(lngLatToTile(0, 0, 1)).toEqual([1, 1]);
    expect(lngLatToTile(11.77, 46.4766, 14)).toEqual([8727, 5797]);
  });

  it('expands {bbox-epsg-3857} exactly like MapLibre 6', () => {
    // Stesse operazioni di getTileBBox (tile_id.ts): l'URL deve coincidere con quello della mappa.
    const ext = 2 * Math.PI * 6378137;
    const t = ext / 2 ** 14;
    const minX = -Math.PI * 6378137;
    const minY = Math.PI * 6378137 - ext;
    const row = 2 ** 14 - 5814 - 1;
    expect(expandTemplate('w?BBOX={bbox-epsg-3857}&z={z}', 14, 8727, 5814)).toBe(
      `w?BBOX=${minX + 8727 * t},${minY + row * t},${minX + 8728 * t},${minY + (row + 1) * t}&z=14`,
    );
    expect(expandTemplate('https://x/{z}/{y}/{x}', 3, 1, 2)).toBe('https://x/3/2/1');
  });

  it('256 px sources go one level above the map zoom, 512 px ones do not; source limits apply', () => {
    expect(zoomsFor(src(), 15)).toEqual([MIN_DOWNLOAD_ZOOM, 16]);
    expect(zoomsFor(src({ tileSize: 512, maxzoom: 15 }), 17)).toEqual([MIN_DOWNLOAD_ZOOM, 15]);
    expect(zoomsFor(src({ minzoom: 13 }), 15)[0]).toBe(13);
  });

  it('counts match the generated jobs and respect source bounds', () => {
    const box = viewFootprint([11.77, 46.4766], 13, 1200, 800);
    const a = src();
    const outside = src({ id: 'fr', template: 'https://fr/{z}/{x}/{y}', bounds: [5, 43.5, 7.8, 46.6] });
    expect(countTiles(outside, box, 15)).toBe(0);
    const jobs = [...tileJobs([a, outside], box, 15)];
    expect(jobs.length).toBe(countTiles(a, box, 15));
    // dai livelli bassi agli alti
    expect(jobs[0].z).toBe(MIN_DOWNLOAD_ZOOM);
    expect(jobs.at(-1)!.z).toBe(16);
    expect(intersectBox([0, 0, 1, 1], [2, 2, 3, 3])).toBeNull();
  });

  it('the footprint is centred on the view and grows with the screen', () => {
    const [w, s, e, n] = viewFootprint([11.77, 46.4766], 14, 1000, 600, 1);
    expect((w + e) / 2).toBeCloseTo(11.77, 6);
    expect(s).toBeLessThan(46.4766);
    expect(n).toBeGreaterThan(46.4766);
    // 1000 px a z14 = 1000/512 tessere da 512 px = 1000/(512·2^14)·360 gradi
    expect(e - w).toBeCloseTo((1000 / (512 * 2 ** 14)) * 360, 9);
  });
});
