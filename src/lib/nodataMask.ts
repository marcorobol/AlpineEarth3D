/**
 * Il WMS ortofoto PAT 2015 alle basse risoluzioni (panoramiche ECW) codifica il
 * "nessun dato" come bianco opaco, sfumato in quasi-bianco dal ricampionamento.
 * Questa funzione rende trasparenti solo le regioni quasi-bianche CONNESSE al
 * bordo della tessera o a pixel già trasparenti; le macchie bianche isolate
 * (tetti, piccoli nevai) restano intatte.
 *
 * Limite noto: un ghiacciaio o nevaio esteso che tocca il bordo della tessera
 * viene trattato come "nessun dato" e lascia vedere il layer sottostante.
 * Per questo il filtro è applicato solo alle tessere di panoramica (vedi PAT_MASK_MIN_TILE_M).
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

/**
 * Larghezza massima (m, EPSG:3857) di una tessera a cui applicare il filtro.
 * Misurato il 2026-12-05: tessere da ~1,2 km (z15) sono pulite; da ~2,4 km (z14) in su
 * contengono bianco di "nessun dato". Si filtra quindi da z14 in giù.
 */
export const PAT_MASK_MIN_TILE_M = 2000;

/** Larghezza della tessera dalla stringa BBOX=minx,miny,maxx,maxy dell'URL WMS. */
export function bboxWidthFromUrl(url: string): number | null {
  const m = /BBOX=([-\d.eE]+),([-\d.eE]+),([-\d.eE]+),([-\d.eE]+)/i.exec(decodeURIComponent(url));
  if (!m) return null;
  return Math.abs(Number(m[3]) - Number(m[1]));
}
