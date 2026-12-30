/** Neve al suolo e neve fresca: scale di colore e disegno della somma sulle ore successive. */

export type Rgb = [number, number, number];
/** Soglie in centimetri; sotto la prima è trasparente. */
export const DEPTH_CM = [1, 5, 20, 50, 100, 200, 300];
export const FRESH_CM = [0.5, 2, 5, 10, 20, 40, 70];
export const SNOW_SCALE: Rgb[] = [[198, 232, 255], [134, 196, 250], [78, 148, 236], [52, 100, 214], [98, 68, 196], [160, 60, 186], [224, 70, 150]];
/** Ore sommate per la neve fresca. */
/** Ore della somma: 24, così la vista c'è anche con i modelli corti (richiesta dell'utente, 2026-12-30; prima 48). */
export const FRESH_HOURS = 24;

/**
 * Quante delle ore (in ordine) si possono scegliere per «Neve 24 h»: quelle che hanno davanti tutte le ore della
 * somma. Zero se il modello è troppo corto (richiesta dell'utente, 2026-12-30).
 */
export function freshReach(times: Date[]): number {
  const limit = (times.at(-1)?.getTime() ?? 0) - FRESH_HOURS * 3_600_000;
  return times.filter((t) => t.getTime() <= limit).length;
}

/** Indice del colore per `cm`, o -1 sotto la prima soglia (o senza dato). */
export function band(cm: number, breaks: number[]): number {
  let i = -1;
  while (i + 1 < breaks.length && cm >= breaks[i + 1]) i++;
  return i;
}

const mercY = (lat: number): number => Math.asinh(Math.tan((lat * Math.PI) / 180));

/**
 * Colora un riquadro [O, S, E, N] in proiezione Mercatore (come lo stende la mappa): `at` dà i cm in un punto.
 * Restituisce i pixel RGBA e la misura.
 */
export function paintBox(box: [number, number, number, number], width: number, at: (lat: number, lng: number) => number, breaks: number[]): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const [w, s, e, n] = box;
  const top = mercY(n);
  const bottom = mercY(s);
  const height = Math.min(1024, Math.max(1, Math.round((width * (top - bottom)) / (((e - w) * Math.PI) / 180))));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++) {
    const lat = (Math.atan(Math.sinh(top - ((j + 0.5) / height) * (top - bottom))) * 180) / Math.PI;
    for (let i = 0; i < width; i++) {
      const c = band(at(lat, w + ((i + 0.5) / width) * (e - w)), breaks);
      if (c >= 0) data.set([...SNOW_SCALE[c], 225], (j * width + i) * 4);
    }
  }
  return { data, width, height };
}
