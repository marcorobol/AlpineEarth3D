/**
 * Il WMS ortofoto PAT 2015 alle basse risoluzioni (panoramiche ECW) codifica il
 * "nessun dato" come bianco opaco, sfumato in quasi-bianco dal ricampionamento.
 * Questa funzione rende trasparenti solo le regioni quasi-bianche CONNESSE al
 * bordo della tessera o a pixel già trasparenti; le macchie bianche isolate
 * (tetti, piccoli nevai) restano intatte.
 *
 * Limite noto: un ghiacciaio o nevaio esteso che tocca il bordo della tessera
 * viene trattato come "nessun dato" e lascia vedere il layer sottostante.
 * Per questo il filtro è applicato solo alle tessere di panoramica (vedi PAT_MASK_MIN_TILE_M);
 * a piena risoluzione si usa il più restrittivo maskFlatNearWhite.
 *
 * @param rgba pixel RGBA modificati sul posto
 * @returns numero di pixel resi trasparenti
 */
export function maskConnectedNearWhite(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 248,
): number {
  const n = width * height;
  const isNearWhite = (p: number): boolean => {
    const i = p * 4;
    return rgba[i + 3] !== 0 && rgba[i] >= threshold && rgba[i + 1] >= threshold && rgba[i + 2] >= threshold;
  };
  const visited = new Uint8Array(n);
  const stack: number[] = [];
  const push = (p: number): void => {
    if (!visited[p] && isNearWhite(p)) {
      visited[p] = 1;
      stack.push(p);
    }
  };
  // Semi: pixel sul bordo e pixel adiacenti a pixel già trasparenti.
  for (let p = 0; p < n; p++) {
    const x = p % width;
    const y = (p - x) / width;
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) push(p);
    else if (rgba[p * 4 + 3] === 0) {
      push(p - 1);
      push(p + 1);
      push(p - width);
      push(p + width);
    }
  }
  let cleared = 0;
  while (stack.length) {
    const p = stack.pop()!;
    rgba[p * 4 + 3] = 0;
    cleared++;
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p < n - width) push(p + width);
  }
  return cleared;
}

export interface FlatFillOptions {
  /** Soglia per canale del quasi-bianco (default 246: il riempimento ha gradienti lenti fino a 247; a 240 si perde calcare sovraesposto sulle Pale). */
  threshold?: number;
  /** Differenza massima per canale tra pixel adiacenti della stessa regione (default 3). */
  tolerance?: number;
  /** Area minima (px) perché una regione sia trattata come riempimento (default 512: sul ghiacciaio della Marmolada a z18 una macchia di neve sovraesposta piatta misura ~260 px). */
  minArea?: number;
  /** Il riempimento è nero piatto invece che bianco (WMS IRDAT del Friuli Venezia Giulia: soglia `threshold` = massimo per canale, default 8). */
  black?: boolean;
}

/**
 * Riempimento di "nessun dato" nelle tessere a piena risoluzione. Misurato il 2026-12-06 al
 * Pordoi (confine provinciale): fuori dalla copertura l'ECW 2015 restituisce un quasi-bianco
 * PIATTO (≈251–252, dev. std. < 0,6 su una tessera z16–z17), non bianco puro.
 *
 * Rende trasparenti le regioni quasi-bianche connesse al bordo o a pixel trasparenti, in cui
 * ogni pixel differisce dal vicino di al massimo `tolerance` per canale, e di area ≥ `minArea`.
 * Neve e calcare a piena risoluzione hanno tessitura e interrompono la regione; i tetti non
 * toccano il bordo. Limite: neve sovraesposta perfettamente piatta al bordo verrebbe tolta
 * (sotto resta comunque Sentinel-2).
 *
 * @returns numero di pixel resi trasparenti
 */
export function maskFlatNearWhite(rgba: Uint8ClampedArray, width: number, height: number, options: FlatFillOptions = {}): number {
  const { black = false, tolerance = 3, minArea = 512 } = options;
  const threshold = options.threshold ?? (black ? 8 : 246);
  const n = width * height;
  const isNearWhite = (p: number): boolean => {
    const i = p * 4;
    if (rgba[i + 3] === 0) return false;
    return black ? rgba[i] <= threshold && rgba[i + 1] <= threshold && rgba[i + 2] <= threshold : rgba[i] >= threshold && rgba[i + 1] >= threshold && rgba[i + 2] >= threshold;
  };
  const close = (a: number, b: number): boolean => {
    const i = a * 4;
    const j = b * 4;
    return (
      Math.abs(rgba[i] - rgba[j]) <= tolerance &&
      Math.abs(rgba[i + 1] - rgba[j + 1]) <= tolerance &&
      Math.abs(rgba[i + 2] - rgba[j + 2]) <= tolerance
    );
  };
  const isSeed = (p: number): boolean => {
    const x = p % width;
    const y = (p - x) / width;
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return true;
    return rgba[(p - 1) * 4 + 3] === 0 || rgba[(p + 1) * 4 + 3] === 0 || rgba[(p - width) * 4 + 3] === 0 || rgba[(p + width) * 4 + 3] === 0;
  };
  const visited = new Uint8Array(n);
  const region: number[] = [];
  const stack: number[] = [];
  let cleared = 0;
  for (let s = 0; s < n; s++) {
    if (visited[s] || !isNearWhite(s) || !isSeed(s)) continue;
    visited[s] = 1;
    stack.push(s);
    region.length = 0;
    while (stack.length) {
      const p = stack.pop()!;
      region.push(p);
      const x = p % width;
      const next = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p < n - width ? p + width : -1];
      for (const q of next) {
        if (q < 0 || visited[q] || !isNearWhite(q) || !close(p, q)) continue;
        visited[q] = 1;
        stack.push(q);
      }
    }
    if (region.length < minArea) continue;
    for (const p of region) rgba[p * 4 + 3] = 0;
    cleared += region.length;
  }
  return cleared;
}

/**
 * Larghezza massima (m, EPSG:3857) di una tessera a cui applicare il filtro.
 * Misurato il 2026-12-05: tessere da ~1,2 km (z15) sono pulite; da ~2,4 km (z14) in su
 * contengono bianco di "nessun dato". Da z14 in giù si usa maskConnectedNearWhite; sotto, solo
 * maskFlatNearWhite (al confine provinciale il riempimento c'è anche a piena risoluzione).
 */
export const PAT_MASK_MIN_TILE_M = 2000;

/** Larghezza della tessera dalla stringa BBOX=minx,miny,maxx,maxy dell'URL WMS. */
export function bboxWidthFromUrl(url: string): number | null {
  const m = /BBOX=([-\d.eE]+),([-\d.eE]+),([-\d.eE]+),([-\d.eE]+)/i.exec(decodeURIComponent(url));
  if (!m) return null;
  return Math.abs(Number(m[3]) - Number(m[1]));
}
