/**
 * Griglie altimetriche e operazioni pure: campionamento bilineare con NoData
 * e fusione per priorità. Nessuna dipendenza dal browser.
 */

/** Griglia regolare, nord in alto. (originX, originY) = angolo NW del pixel (0,0). */
export interface Grid {
  data: Float32Array;
  width: number;
  height: number;
  originX: number;
  originY: number;
  resX: number;
  resY: number; // positivo: le righe scendono verso sud
  nodata: number | null;
}

const isValid = (v: number, nodata: number | null): boolean =>
  Number.isFinite(v) && v !== nodata && v > -1000 && v < 9000;

/**
 * Valore bilineare alla coordinata (x, y) nel CRS della griglia.
 * Se uno dei 4 vicini è NoData usa la media dei validi; se nessuno è valido → NaN.
 */
export function sampleBilinear(g: Grid, x: number, y: number): number {
  const fx = (x - g.originX) / g.resX - 0.5;
  const fy = (g.originY - y) / g.resY - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  let sum = 0;
  let wsum = 0;
  let validCount = 0;
  let plain = 0;
  for (let dy = 0; dy <= 1; dy++) {
    const yy = y0 + dy;
    if (yy < 0 || yy >= g.height) continue;
    for (let dx = 0; dx <= 1; dx++) {
      const xx = x0 + dx;
      if (xx < 0 || xx >= g.width) continue;
      const v = g.data[yy * g.width + xx];
      if (!isValid(v, g.nodata)) continue;
      const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
      sum += v * w;
      wsum += w;
      plain += v;
      validCount++;
    }
  }
  if (validCount === 0) return NaN;
  if (validCount === 4) return sum;
  if (wsum > 1e-9) return sum / wsum;
  return plain / validCount;
}

/**
 * Fonde più strati (stesso numero di pixel) per priorità: il primo valore finito vince.
 * @returns quote fuse (NaN dove nessuno strato è valido) e indice dello strato usato (255 = nessuno).
 */
export function fuseByPriority(layers: (Float32Array | null)[], n: number): { elev: Float32Array; src: Uint8Array } {
  const elev = new Float32Array(n).fill(NaN);
  const src = new Uint8Array(n).fill(255);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < layers.length; k++) {
      const l = layers[k];
      if (!l) continue;
      const v = l[i];
      if (Number.isFinite(v)) {
        elev[i] = v;
        src[i] = k;
        break;
      }
    }
  }
  return { elev, src };
}

/**
 * Come fuseByPriority, ma legge gli strati uno alla volta nell'ordine di priorità e si ferma quando ogni campione ha
 * già una quota: dove lo strato migliore copre tutta la tessera gli altri non vengono scaricati. Costo: ai bordi delle
 * coperture le letture sono in serie invece che in parallelo.
 */
export async function fuseInOrder<L>(
  layers: readonly L[],
  sample: (l: L) => Promise<Float32Array | null>,
  n: number,
): Promise<{ elev: Float32Array; src: Uint8Array; read: number }> {
  const elev = new Float32Array(n).fill(NaN);
  const src = new Uint8Array(n).fill(255);
  let missing = n;
  let read = 0;
  for (let k = 0; k < layers.length && missing > 0; k++) {
    const l = await sample(layers[k]);
    read++;
    if (!l) continue;
    for (let i = 0; i < n; i++) {
      if (src[i] !== 255) continue;
      const v = l[i];
      if (Number.isFinite(v)) {
        elev[i] = v;
        src[i] = k;
        missing--;
      }
    }
  }
  return { elev, src, read };
}

/** Conteggio pixel per strato (per statistiche/infobar). */
export function sourceHistogram(src: Uint8Array, layers: number): number[] {
  const h = new Array<number>(layers + 1).fill(0);
  for (const s of src) h[s === 255 ? layers : s]++;
  return h;
}
