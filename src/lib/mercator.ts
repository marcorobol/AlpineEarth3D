/** Web Mercator (EPSG:3857) e tessere XYZ: funzioni pure. */

export const R = 6378137;
export const HALF = Math.PI * R; // 20037508.34

export function lngLatTo3857(lng: number, lat: number): [number, number] {
  return [(lng * HALF) / 180, Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * R];
}

export function m3857ToLngLat(x: number, y: number): [number, number] {
  return [(x / HALF) * 180, (Math.atan(Math.exp(y / R)) * 360) / Math.PI - 90];
}

export interface Bbox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Estensione in EPSG:3857 della tessera XYZ. */
export function tileBounds3857(z: number, x: number, y: number): Bbox {
  const size = (2 * HALF) / 2 ** z;
  const minX = -HALF + x * size;
  const maxY = HALF - y * size;
  return { minX, minY: maxY - size, maxX: minX + size, maxY };
}

/** Coordinate 3857 del centro del pixel (i, j) di una tessera di n×n pixel. */
export function tilePixelCenter(b: Bbox, n: number, i: number, j: number): [number, number] {
  const px = (b.maxX - b.minX) / n;
  return [b.minX + (i + 0.5) * px, b.maxY - (j + 0.5) * px];
}

/** Passo a terra (m) di un pixel di tessera n px a zoom z e latitudine lat. */
export function groundPixelM(z: number, n: number, latDeg: number): number {
  return ((2 * HALF) / 2 ** z / n) * Math.cos((latDeg * Math.PI) / 180);
}
