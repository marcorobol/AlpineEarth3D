/**
 * Pendenza di una griglia di quote: funzioni pure, senza dipendenze dal browser.
 */

import type { SlopeClass, SlopePalette } from '../config/slopePalettes';

/** Tessere adiacenti allo stesso livello (stessa griglia n×n): null o assenti se non disponibili. */
export interface AdjacentTiles {
  north?: Float32Array | null;
  south?: Float32Array | null;
  west?: Float32Array | null;
  east?: Float32Array | null;
  northWest?: Float32Array | null;
  northEast?: Float32Array | null;
  southWest?: Float32Array | null;
  southEast?: Float32Array | null;
}

/**
 * Larghezza (m) della finestra su cui si stima la pendenza. A passo fisso in metri l'aspetto resta
 * simile a ogni zoom e con ogni passo del dato (2,5–5 m in Alto Adige e Mapterhorn, 0,5 m LiDAR):
 * senza, con il LiDAR ogni masso e ogni piede di albero fanno classe a sé.
 */
export const SLOPE_WINDOW_M = 10;

/**
 * Raggio (pixel) della finestra per un passo a terra `cellM`: 0 finché un pixel è già largo quanto
 * la finestra. La finestra effettiva è di 2r+1 pixel, cioè circa 10 m (da 10 m a 10 m + un pixel).
 */
export function slopeRadius(cellM: number): number {
  return Math.max(0, Math.round((SLOPE_WINDOW_M / cellM - 1) / 2));
}

/**
 * Griglia (n+2m)×(n+2m) con un margine di `margin` pixel attorno a `h` (n×n, nord in alto),
 * NaN = dato assente. Il margine viene dalle tessere adiacenti (i lati e, per gli angoli, le
 * diagonali), così la pendenza al bordo è la stessa che calcola la tessera accanto (nessuna linea di
 * giunzione). Senza vicine è estrapolato dalla tessera stessa: in linea retta dai lati, come un
 * piano dagli angoli; equivale a una differenza a un lato.
 */
export function padHeights(h: Float32Array, n: number, nb: AdjacentTiles, margin = 1): Float32Array {
  const w = n + 2 * margin;
  const out = new Float32Array(w * w).fill(NaN);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[(j + margin) * w + i + margin] = h[j * n + i];
  const side = (a: number, b: number, k: number): number => a + k * (a - b); // estrapolazione: NaN se manca il dato
  for (let j = 0; j < n; j++) {
    const row = (j + margin) * w;
    for (let k = 1; k <= margin; k++) {
      out[row + margin - k] = nb.west ? nb.west[j * n + n - k] : side(h[j * n], h[j * n + 1], k);
      out[row + w - margin - 1 + k] = nb.east ? nb.east[j * n + k - 1] : side(h[j * n + n - 1], h[j * n + n - 2], k);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 1; k <= margin; k++) {
      out[(margin - k) * w + i + margin] = nb.north ? nb.north[(n - k) * n + i] : side(h[i], h[n + i], k);
      out[(w - margin - 1 + k) * w + i + margin] = nb.south ? nb.south[(k - 1) * n + i] : side(h[(n - 1) * n + i], h[(n - 2) * n + i], k);
    }
  }
  // Angoli: dall'angolo opposto della tessera diagonale; senza, un piano per i due lati già in `out`.
  const corners: [number, number, Float32Array | null | undefined][] = [
    [-1, -1, nb.northWest],
    [1, -1, nb.northEast],
    [-1, 1, nb.southWest],
    [1, 1, nb.southEast],
  ];
  for (const [sx, sy, diag] of corners) {
    const i0 = sx < 0 ? 0 : n - 1;
    const j0 = sy < 0 ? 0 : n - 1;
    const edgeRow = (margin + j0) * w;
    for (let ky = 1; ky <= margin; ky++)
      for (let kx = 1; kx <= margin; kx++) {
        const row = margin + j0 + sy * ky;
        const col = margin + i0 + sx * kx;
        out[row * w + col] = diag
          ? diag[(sy < 0 ? n - ky : ky - 1) * n + (sx < 0 ? n - kx : kx - 1)]
          : out[row * w + margin + i0] + out[edgeRow + col] - out[edgeRow + margin + i0];
      }
  }
  return out;
}

/**
 * Pendenza in gradi (0–90) dei pixel di una griglia n×n: differenze centrali tra le quote medie in
 * una finestra di `radius` pixel (vedi padHeights, che deve aver lasciato radius+1 pixel di margine),
 * con passo a terra `cellM` metri.
 *
 * Vicino a un buco la finestra si restringe, per tutti e cinque i centri del pixel, fino alla più
 * grande tutta piena: la media di una finestra monca avrebbe il baricentro spostato e sbagliava
 * fino a 10° lungo i bordi dei buchi. Un pixel senza quota, o con un vicino dei quattro senza
 * quota, non ha pendenza (NaN): un buco nel modello non si colora con la pendenza dei dintorni.
 */
export function slopeDegrees(padded: Float32Array, n: number, cellM: number, radius = 0): Float32Array {
  const w = n + 2 * (radius + 1);
  // Somme prefisse dei valori e dei conteggi (dove c'è dato): ogni finestra in tempo costante.
  const W = w + 1;
  const sum = new Float64Array(W * W);
  const cnt = new Float64Array(W * W);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const v = padded[y * w + x];
      const o = (y + 1) * W + x + 1;
      const ok = !Number.isNaN(v);
      sum[o] = (ok ? v : 0) + sum[o - 1] + sum[o - W] - sum[o - W - 1];
      cnt[o] = (ok ? 1 : 0) + cnt[o - 1] + cnt[o - W] - cnt[o - W - 1];
    }
  const count = (cx: number, cy: number, r: number): number => {
    const y0 = cy - r, x0 = cx - r, y1 = cy + r + 1, x1 = cx + r + 1;
    return cnt[y1 * W + x1] - cnt[y0 * W + x1] - cnt[y1 * W + x0] + cnt[y0 * W + x0];
  };
  // Per ogni centro (il pixel e i suoi quattro vicini: griglia (n+2)×(n+2)) il raggio della più grande
  // finestra tutta piena; −1 se il centro stesso non ha dato.
  const SW = n + 2;
  const maxR = new Int16Array(SW * SW).fill(-1);
  for (let j = 0; j < SW; j++)
    for (let i = 0; i < SW; i++) {
      const cx = i + radius, cy = j + radius;
      for (let r = radius; r >= 0; r--)
        if (count(cx, cy, r) === (2 * r + 1) ** 2) {
          maxR[j * SW + i] = r;
          break;
        }
    }
  const out = new Float32Array(n * n).fill(NaN);
  const inv = 180 / Math.PI;
  const perMeter = 1 / (2 * cellM);
  const m = radius + 1;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(padded[(j + m) * w + i + m])) continue;
      const c = (j + 1) * SW + i + 1;
      const r = Math.min(maxR[c], maxR[c - 1], maxR[c + 1], maxR[c - SW], maxR[c + SW]);
      if (r < 0) continue;
      const cx = i + m, cy = j + m;
      const y0 = cy - r, x0 = cx - r, y1 = cy + r + 1, x1 = cx + r + 1;
      // Media (moltiplicata per il numero fisso di celle) della finestra centrata in (cx + dx, cy + dy).
      const box = (dx: number, dy: number): number => {
        const X1 = x1 + dx, X0 = x0 + dx;
        return sum[(y1 + dy) * W + X1] - sum[(y0 + dy) * W + X1] - sum[(y1 + dy) * W + X0] + sum[(y0 + dy) * W + X0];
      };
      out[j * n + i] = Math.atan(Math.hypot(box(1, 0) - box(-1, 0), box(0, 1) - box(0, -1)) * (perMeter / (2 * r + 1) ** 2)) * inv;
    }
  return out;
}

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** Colore `#rrggbb` con opacità, per i fogli di stile. */
export const cssSlopeColor = (c: SlopeClass): string => {
  const [r, g, b] = rgb(c.color);
  return c.alpha === undefined ? c.color : `rgba(${r}, ${g}, ${b}, ${c.alpha})`;
};

/** Indice della classe di `p` per una pendenza in gradi. */
export const slopeClassIndex = (p: SlopePalette, deg: number): number => {
  let k = 0;
  while (k < p.classes.length - 1 && deg >= (p.classes[k].until ?? Infinity)) k++;
  return k;
};

/**
 * Scrive in `rgba` (lunghezza 4 volte i pixel) i colori delle classi; alpha 0 dove non c'è pendenza.
 * Colori di `p` nella codifica PNG (alpha non premoltiplicata).
 */
export function colorizeSlope(slope: Float32Array, p: SlopePalette, rgba: Uint8ClampedArray): void {
  const cls = p.classes.map((c) => ({ ...rgb(c.color), a: Math.round((c.alpha ?? 1) * 255) }));
  rgba.fill(0);
  for (let i = 0; i < slope.length; i++) {
    const d = slope[i];
    if (Number.isNaN(d)) continue;
    const c = cls[slopeClassIndex(p, d)];
    const o = i * 4;
    rgba[o] = c[0];
    rgba[o + 1] = c[1];
    rgba[o + 2] = c[2];
    rgba[o + 3] = c.a;
  }
}
