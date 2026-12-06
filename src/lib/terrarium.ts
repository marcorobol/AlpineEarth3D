/** Codifica Terrarium (Mapzen): h = R*256 + G + B/256 - 32768, precisione 1/256 m. */

export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Scrive in `rgba` (lunghezza 4·n) la codifica Terrarium di `elev`; NaN → 0 m. */
export function encodeTerrarium(elev: Float32Array, rgba: Uint8ClampedArray): void {
  for (let i = 0; i < elev.length; i++) {
    const h = Number.isFinite(elev[i]) ? elev[i] : 0;
    const v = Math.max(0, Math.min(65535.996, h + 32768));
    const r = Math.floor(v / 256);
    const g = Math.floor(v - r * 256);
    const b = Math.round((v - r * 256 - g) * 256);
    const o = i * 4;
    // b = 256 per arrotondamento → riporta su g
    if (b === 256) {
      rgba[o] = r + (g === 255 ? 1 : 0);
      rgba[o + 1] = g === 255 ? 0 : g + 1;
      rgba[o + 2] = 0;
    } else {
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
    }
    rgba[o + 3] = 255;
  }
}
