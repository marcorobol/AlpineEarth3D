/**
 * Simulazione del dato del terreno (pannello Livelli, solo per la sessione): passo più grossolano e quote arrotondate,
 * per vedere a occhio che cosa si perderebbe con un dato meno fine o con il formato compatto (quote a 10 cm).
 * Applicata alle tessere HD già fuse, prima della codifica Terrarium.
 */
export interface DemSimulation {
  /** Passo simulato in metri (0 = dato originale). Solo verso il più grossolano: non si inventa dettaglio. */
  stepM: number;
  /** Arrotondamento delle quote in metri (0 = nessuno; 0,1 = formato compatto proposto). */
  roundM: number;
}

export const NO_SIMULATION: DemSimulation = { stepM: 0, roundM: 0 };

/** Margine in pixel da leggere attorno alla tessera per un fattore k: il filtro vede i vicini e non lascia giunte. */
export const simMargin = (k: number): number => (k < 2 ? 0 : k);

/**
 * Passo simulato di k pixel: due passate di media mobile larga k (in x e in y), cioè un filtro triangolare largo 2k,
 * circa quello che fanno la media a blocchi di un dato a passo k e l'interpolazione bilineare del renderer. Il filtro
 * non dipende dalla posizione, quindi tessere vicine lette con un margine di k pixel combaciano. NaN (nessun dato)
 * esclusi dalla media e lasciati dove sono. Griglia m×m, modificata sul posto.
 */
export function smooth(elev: Float32Array, m: number, k: number): void {
  if (k < 2) return;
  const tmp = new Float32Array(m * m);
  // Con k pari la finestra non è centrata: le due passate la spostano in versi opposti e lo scarto si annulla.
  const pass = (src: Float32Array, dst: Float32Array, dx: number, dy: number, lo: number): void => {
    const hi = k - 1 - lo;
    for (let y = 0; y < m; y++)
      for (let x = 0; x < m; x++) {
        const i = y * m + x;
        if (!Number.isFinite(elev[i])) {
          dst[i] = NaN;
          continue;
        }
        let s = 0;
        let c = 0;
        for (let t = -lo; t <= hi; t++) {
          const xx = x + t * dx;
          const yy = y + t * dy;
          if (xx < 0 || yy < 0 || xx >= m || yy >= m) continue;
          const v = src[yy * m + xx];
          if (Number.isFinite(v)) {
            s += v;
            c++;
          }
        }
        dst[i] = c ? s / c : src[i];
      }
  };
  for (const lo of [Math.floor((k - 1) / 2), Math.ceil((k - 1) / 2)]) {
    pass(elev, tmp, 1, 0, lo);
    pass(tmp, elev, 0, 1, lo);
  }
}

/** Ritaglia il centro n×n di una griglia m×m con margine `pad`. */
export function crop(elev: Float32Array, m: number, pad: number): Float32Array {
  const n = m - 2 * pad;
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) out.set(elev.subarray((y + pad) * m + pad, (y + pad) * m + pad + n), y * n);
  return out;
}

export function roundHeights(elev: Float32Array, stepM: number): void {
  if (!(stepM > 0)) return;
  for (let i = 0; i < elev.length; i++) if (Number.isFinite(elev[i])) elev[i] = Math.round(elev[i] / stepM) * stepM;
}

/** Fattore di blocco per un passo simulato e il lato a terra del pixel della tessera. */
export const blockFactor = (stepM: number, pixelM: number): number => (stepM > 0 ? Math.max(1, Math.round(stepM / pixelM)) : 1);
