import type { HdDem } from '../dem/hdDem';
import { lngLatTo3857 } from '../lib/mercator';

const HALF = Math.PI * 6378137;

/** Quote (m) dal DEM HD allo zoom `z`, per coordinate Web Mercator; le tessere si riusano nella stessa lettura. */
export function heightSampler(hd: HdDem, z: number): (mx: number, my: number) => Promise<number> {
  const tile = (2 * HALF) / 2 ** z;
  const tiles = new Map<string, Promise<Float32Array>>();
  return async (mx, my) => {
    const tx = (mx + HALF) / tile;
    const ty = (HALF - my) / tile;
    const key = `${Math.floor(tx)}/${Math.floor(ty)}`;
    let t = tiles.get(key);
    if (!t) tiles.set(key, (t = hd.pixelHeights(z, Math.floor(tx), Math.floor(ty))));
    const v = (await t)[Math.floor((ty % 1) * 256) * 256 + Math.floor((tx % 1) * 256)];
    return Number.isFinite(v) ? v : 0;
  };
}

export const elevationAt = (hd: HdDem, lng: number, lat: number): Promise<number> => heightSampler(hd, 12)(...lngLatTo3857(lng, lat));
