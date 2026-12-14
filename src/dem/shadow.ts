/**
 * Ombre portate del sole su una griglia di quote: funzioni pure, senza dipendenze dal browser.
 * Per ogni pixel un raggio verso il sole: se il terreno lo supera, il pixel è in ombra (bordo netto, a differenza
 * dell'ombreggiatura di MapLibre che ha solo una luce fissa e nessuna ombra portata).
 */

import type { AdjacentTiles } from './slope';

/** Margine (pixel) attorno alla tessera: oltre non si vedono ostacoli, quindi le ombre più lunghe sono tagliate. */
export const SHADOW_MARGIN = 128;

/** Campioni a passo uguale prima di raddoppiare il passo (il passo cresce con la distanza: lontano basta meno). */
const SAMPLES_PER_STEP = 32;

/**
 * Griglia (n+2m)×(n+2m) con la tessera al centro e il margine preso dalle vicine (lati e diagonali). Dove una vicina
 * manca resta NaN, cioè nessun ostacolo: a differenza di `padHeights` (pendenze) non si estrapola, perché
 * un'estrapolazione inventerebbe versanti e quindi ombre che non ci sono.
 */
export function padForShadow(h: Float32Array, n: number, nb: AdjacentTiles, margin = SHADOW_MARGIN): Float32Array {
  const w = n + 2 * margin;
  const out = new Float32Array(w * w).fill(NaN);
  const grid: (Float32Array | null | undefined)[][] = [
    [nb.northWest, nb.north, nb.northEast],
    [nb.west, h, nb.east],
    [nb.southWest, nb.south, nb.southEast],
  ];
  for (let ty = 0; ty < 3; ty++) {
    for (let tx = 0; tx < 3; tx++) {
      const src = grid[ty][tx];
      if (!src) continue;
      const x0 = margin + (tx - 1) * n; // colonna della griglia in cui comincia la tessera
      const y0 = margin + (ty - 1) * n;
      const iFrom = Math.max(0, -x0);
      const iTo = Math.min(n, w - x0);
      for (let j = Math.max(0, -y0); j < Math.min(n, w - y0); j++) {
        for (let i = iFrom; i < iTo; i++) out[(y0 + j) * w + x0 + i] = src[j * n + i];
      }
    }
  }
  return out;
}

/**
 * Maschera dell'ombra della tessera n×n (1 = in ombra, 0 = al sole). `padded` è (n+2·margin)² con nord in alto,
 * `cellM` il passo a terra di un pixel (m), `azimuthDeg` da nord in senso orario, `altitudeDeg` sopra l'orizzonte.
 * Sole sotto l'orizzonte: tutto in ombra. Pixel senza quota (NaN): al sole, non si può dire.
 */
export function shadowMask(padded: Float32Array, n: number, margin: number, cellM: number, azimuthDeg: number, altitudeDeg: number): Uint8Array {
  const out = new Uint8Array(n * n);
  if (altitudeDeg <= 0) return out.fill(1);
  const w = n + 2 * margin;
  const az = (azimuthDeg * Math.PI) / 180;
  // Verso il sole in pixel: est a destra (+x), nord in alto (−y).
  const dx = Math.sin(az);
  const dy = -Math.cos(az);
  const rise = Math.tan((altitudeDeg * Math.PI) / 180) * cellM; // metri di salita del raggio per pixel percorso
  let hMax = -Infinity;
  for (let k = 0; k < padded.length; k++) if (padded[k] > hMax) hMax = padded[k];

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h0 = padded[(j + margin) * w + i + margin];
      if (Number.isNaN(h0)) continue;
      const px = i + margin;
      const py = j + margin;
      let s = 1;
      let step = 1;
      let count = 0;
      while (s <= margin) {
        const rayH = h0 + s * rise;
        if (rayH >= hMax) break; // il raggio è sopra qualunque terreno: al sole
        const x = px + dx * s;
        const y = py + dy * s;
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= w - 1 || yi >= w - 1) break;
        // Da vicino interpolazione bilineare (bordi senza scalini), da lontano il campione più vicino.
        let hs: number;
        if (step === 1) {
          const fx = x - xi;
          const fy = y - yi;
          const a = padded[yi * w + xi];
          const b = padded[yi * w + xi + 1];
          const c = padded[(yi + 1) * w + xi];
          const d = padded[(yi + 1) * w + xi + 1];
          hs = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy; // NaN se manca un angolo: mai ostacolo
        } else {
          hs = padded[Math.round(y) * w + Math.round(x)];
        }
        if (hs > rayH) {
          out[j * n + i] = 1;
          break;
        }
        s += step;
        if (++count % SAMPLES_PER_STEP === 0) step *= 2;
      }
    }
  }
  return out;
}

/** Colore dell'ombra (RGBA): blu-notte con una buona opacità, così sulle foto l'ombra si legge netta. */
export const SHADOW_RGBA = [15, 25, 45, 150] as const;

/** Riempie `rgba` (n×n×4) con il colore dell'ombra dove la maschera è 1 e trasparente altrove. */
export function colorizeShadow(mask: Uint8Array, rgba: Uint8ClampedArray): void {
  const [r, g, b, a] = SHADOW_RGBA;
  for (let k = 0; k < mask.length; k++) {
    if (mask[k]) {
      rgba[k * 4] = r;
      rgba[k * 4 + 1] = g;
      rgba[k * 4 + 2] = b;
      rgba[k * 4 + 3] = a;
    } else {
      rgba[k * 4 + 3] = 0;
    }
  }
}
