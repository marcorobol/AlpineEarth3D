import type { Grid } from './grid';

/** Intestazione ESRI ASCII Grid (le chiavi sono normalizzate in minuscolo). */
export interface AsciiHeader {
  ncols: number;
  nrows: number;
  /** Angolo SW del pixel SW (se il file usa XLLCENTER viene convertito). */
  xll: number;
  yll: number;
  cellsize: number;
  nodata: number | null;
}

/**
 * Legge un ESRI ASCII Grid. NoData → NaN nella griglia restituita.
 * Supporta XLLCORNER/YLLCORNER e XLLCENTER/YLLCENTER (DTM LiDAR PAT: centri cella).
 */
export function parseEsriAscii(text: string): { header: AsciiHeader; grid: Grid } {
  const kv = new Map<string, number>();
  let pos = 0;
  // Le righe di intestazione iniziano con una lettera; i dati con cifra o segno.
  for (;;) {
    const end = text.indexOf('\n', pos);
    const line = text.slice(pos, end < 0 ? text.length : end).trim();
    if (!/^[A-Za-z]/.test(line)) break;
    const [k, v] = line.split(/\s+/);
    kv.set(k.toLowerCase(), Number(v));
    pos = end < 0 ? text.length : end + 1;
  }
  const need = (k: string): number => {
    const v = kv.get(k);
    if (v === undefined || !Number.isFinite(v)) throw new Error(`ESRI ASCII: manca ${k}`);
    return v;
  };
  const ncols = need('ncols');
  const nrows = need('nrows');
  const cellsize = need('cellsize');
  const half = kv.has('xllcenter') ? cellsize / 2 : 0;
  const xll = (kv.get('xllcenter') ?? need('xllcorner')) - half;
  const yll = (kv.get('yllcenter') ?? need('yllcorner')) - half;
  const nodata = kv.get('nodata_value') ?? null;

  const data = new Float32Array(ncols * nrows);
  let i = 0;
  const n = text.length;
  while (i < data.length && pos < n) {
    // Parser manuale: ~4× più veloce di split() su file da 8 MB.
    let c = text.charCodeAt(pos);
    while (pos < n && (c === 32 || c === 10 || c === 13 || c === 9)) c = text.charCodeAt(++pos);
    const start = pos;
    while (pos < n && c !== 32 && c !== 10 && c !== 13 && c !== 9) c = text.charCodeAt(++pos);
    if (pos > start) {
      const v = Number(text.slice(start, pos));
      data[i++] = nodata !== null && v === nodata ? NaN : v;
    }
  }
  if (i !== data.length) throw new Error(`ESRI ASCII: attesi ${data.length} valori, letti ${i}`);
  return {
    header: { ncols, nrows, xll, yll, cellsize, nodata },
    grid: { data, width: ncols, height: nrows, originX: xll, originY: yll + nrows * cellsize, resX: cellsize, resY: cellsize, nodata: null },
  };
}

/** Unisce griglie con lo stesso passo, allineate, in un'unica griglia (NaN dove scoperta). */
export function mosaic(grids: Grid[]): Grid {
  if (!grids.length) throw new Error('mosaic: nessuna griglia');
  const res = grids[0].resX;
  for (const g of grids)
    if (Math.abs(g.resX - res) > 1e-9 || Math.abs(g.resY - res) > 1e-9) throw new Error('mosaic: passi diversi');
  const minX = Math.min(...grids.map((g) => g.originX));
  const maxY = Math.max(...grids.map((g) => g.originY));
  const maxX = Math.max(...grids.map((g) => g.originX + g.width * res));
  const minY = Math.min(...grids.map((g) => g.originY - g.height * res));
  const width = Math.round((maxX - minX) / res);
  const height = Math.round((maxY - minY) / res);
  const data = new Float32Array(width * height).fill(NaN);
  for (const g of grids) {
    const ox = Math.round((g.originX - minX) / res);
    const oy = Math.round((maxY - g.originY) / res);
    if (Math.abs(ox * res - (g.originX - minX)) > 1e-6 || Math.abs(oy * res - (maxY - g.originY)) > 1e-6)
      throw new Error('mosaic: griglie non allineate');
    for (let r = 0; r < g.height; r++) data.set(g.data.subarray(r * g.width, (r + 1) * g.width), (oy + r) * width + ox);
  }
  return { data, width, height, originX: minX, originY: maxY, resX: res, resY: res, nodata: null };
}

/**
 * Tessera genitore n×n dai 4 figli n×n (ordine NW, NE, SW, SE; null = assente) con media 2×2
 * che ignora i NaN: in Web Mercator i 4 pixel figli coprono esattamente il pixel genitore.
 */
export function downsampleQuad(children: (Float32Array | null)[], n: number): Float32Array {
  const out = new Float32Array(n * n).fill(NaN);
  const h = n / 2;
  children.forEach((c, q) => {
    if (!c) return;
    const ox = (q % 2) * h;
    const oy = Math.floor(q / 2) * h;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < h; i++) {
        let s = 0;
        let k = 0;
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const v = c[(2 * j + dj) * n + 2 * i + di];
          if (Number.isFinite(v)) {
            s += v;
            k++;
          }
        }
        if (k) out[(oy + j) * n + ox + i] = s / k;
      }
  });
  return out;
}
