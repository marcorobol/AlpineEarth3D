/** Esposizione dei versanti (verso dove scende il pendio): funzioni pure sulle stesse griglie delle pendenze. */

/** Nome della «colorazione» nelle tessere delle pendenze che mostra l'esposizione. */
export const ASPECT_PALETTE = 'aspect';
/** Sotto questa pendenza l'esposizione conta poco (e sul piano è rumore): trasparente. */
export const ASPECT_MIN_SLOPE = 15;

/** Finestra (m) su cui si media la quota: più larga di quella delle pendenze, altrimenti ogni masso cambia colore. */
const ASPECT_WINDOW_M = 40;
/** Almeno 3×3 pixel: anche dove un pixel è già largo, il pixel singolo dà un mosaico illeggibile. */
export const aspectRadius = (cellM: number): number => Math.max(2, Math.round((ASPECT_WINDOW_M / cellM - 1) / 2));

/** Otto settori di 45°, in senso orario da nord. Nord freddo (blu), sud caldo (rosso). */
export const ASPECT_SECTORS: { label: string; color: string }[] = [
  { label: 'N', color: '#1f4fd1' },
  { label: 'NE', color: '#27b3d9' },
  { label: 'E', color: '#3fbf5a' },
  { label: 'SE', color: '#e6d21f' },
  { label: 'S', color: '#e3261f' },
  { label: 'SO', color: '#f0801a' },
  { label: 'O', color: '#c63fb0' },
  { label: 'NO', color: '#6a3fd1' },
];

export const aspectSector = (deg: number): number => Math.round((((deg % 360) + 360) % 360) / 45) % 8;

/**
 * Colora una griglia n×n a partire dalle quote con margine (`padHeights`, almeno radius+1 pixel): gradiente tra le medie
 * di finestre di `radius` pixel; trasparente dove manca il dato o la pendenza è sotto `ASPECT_MIN_SLOPE`.
 */
export function colorizeAspect(padded: Float32Array, n: number, cellM: number, radius: number, rgba: Uint8ClampedArray): void {
  const m = radius + 1;
  const w = n + 2 * m;
  const colors = ASPECT_SECTORS.map((s) => [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16)));
  const minGrad = Math.tan((ASPECT_MIN_SLOPE * Math.PI) / 180);
  const size = (2 * radius + 1) ** 2;
  // Somme prefisse (e conteggio dei mancanti): ogni finestra in tempo costante.
  const W = w + 1;
  const sum = new Float64Array(W * W);
  const holes = new Int32Array(W * W);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const v = padded[y * w + x];
      const o = (y + 1) * W + x + 1;
      const bad = Number.isNaN(v);
      sum[o] = (bad ? 0 : v) + sum[o - 1] + sum[o - W] - sum[o - W - 1];
      holes[o] = (bad ? 1 : 0) + holes[o - 1] + holes[o - W] - holes[o - W - 1];
    }
  const box = (cx: number, cy: number): number => {
    const y0 = cy - radius, x0 = cx - radius, y1 = cy + radius + 1, x1 = cx + radius + 1;
    if (holes[y1 * W + x1] - holes[y0 * W + x1] - holes[y1 * W + x0] + holes[y0 * W + x0]) return NaN;
    return (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / size;
  };
  rgba.fill(0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i + m;
      const y = j + m;
      // Le righe scendono verso sud: verso nord è la riga sopra.
      const dE = (box(x + 1, y) - box(x - 1, y)) / (2 * cellM);
      const dN = (box(x, y - 1) - box(x, y + 1)) / (2 * cellM);
      if (!(Math.hypot(dE, dN) >= minGrad)) continue; // anche NaN (dato assente)
      const c = colors[aspectSector((Math.atan2(-dE, -dN) * 180) / Math.PI)];
      const o = (j * n + i) * 4;
      rgba[o] = c[0];
      rgba[o + 1] = c[1];
      rgba[o + 2] = c[2];
      rgba[o + 3] = 150;
    }
}
