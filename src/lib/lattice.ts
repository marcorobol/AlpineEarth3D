import type { Bbox } from './mercator';
import { m3857ToUtm32 } from './proj';

/**
 * Coordinate UTM (32N salvo `toUtm`) dei centri pixel di una tessera Web Mercator n×n, interpolate da un
 * reticolo (L+1)² trasformato con proj4: a scala di tessera la proiezione è regolare,
 * l'errore è sub-millimetrico e si evitano n² chiamate a proj4.
 * Gli indici (i, j) possono essere frazionari (es. -0.5 per gli spigoli).
 */
export function utmLattice(
  b: Bbox,
  n: number,
  lattice = 16,
  toUtm: (x: number, y: number) => [number, number] = m3857ToUtm32,
): (i: number, j: number) => [number, number] {
  const L = lattice;
  const pts: [number, number][] = [];
  for (let v = 0; v <= L; v++)
    for (let u = 0; u <= L; u++) {
      const x = b.minX + ((b.maxX - b.minX) * u) / L;
      const y = b.maxY - ((b.maxY - b.minY) * v) / L;
      pts.push(toUtm(x, y));
    }
  return (i, j) => {
    const fu = ((i + 0.5) / n) * L;
    const fv = ((j + 0.5) / n) * L;
    const u0 = Math.max(0, Math.min(Math.floor(fu), L - 1));
    const v0 = Math.max(0, Math.min(Math.floor(fv), L - 1));
    const tu = fu - u0;
    const tv = fv - v0;
    const p00 = pts[v0 * (L + 1) + u0];
    const p10 = pts[v0 * (L + 1) + u0 + 1];
    const p01 = pts[(v0 + 1) * (L + 1) + u0];
    const p11 = pts[(v0 + 1) * (L + 1) + u0 + 1];
    return [
      (1 - tv) * ((1 - tu) * p00[0] + tu * p10[0]) + tv * ((1 - tu) * p01[0] + tu * p11[0]),
      (1 - tv) * ((1 - tu) * p00[1] + tu * p10[1]) + tv * ((1 - tu) * p01[1] + tu * p11[1]),
    ];
  };
}
