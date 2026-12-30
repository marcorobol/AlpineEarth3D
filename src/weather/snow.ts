/** Neve al suolo e neve fresca: scale di colore e disegno della somma sulle ore successive. */

export type Rgb = [number, number, number];
/** Soglie in centimetri; sotto la prima è trasparente. */
export const DEPTH_CM = [1, 5, 20, 50, 100, 200, 300];
export const FRESH_CM = [0.5, 2, 5, 10, 20, 40, 70];
export const SNOW_SCALE: Rgb[] = [[198, 232, 255], [134, 196, 250], [78, 148, 236], [52, 100, 214], [98, 68, 196], [160, 60, 186], [224, 70, 150]];
/** Ore sommate per la neve fresca. */
export const FRESH_HOURS = 48;

/** Ore davvero sommate: il modello può finire prima delle 48 dopo l'ora scelta (ICON-CH1 ne ha 33 in tutto). */
export const coveredHours = (from: Date, last: Date): number => Math.max(0, Math.min(FRESH_HOURS, Math.round((last.getTime() - from.getTime()) / 3_600_000)));

/** La riga sotto la mappa: la neve al centro, con le ore a cui si riferisce. */
export function freshText(hours: number, value: string): string {
  if (!hours) return 'Il modello non arriva oltre quest’ora: nessuna neve da sommare';
  return hours < FRESH_HOURS ? `Neve fresca al centro in ${hours} h, non ${FRESH_HOURS} (il modello finisce lì): ${value}` : `Neve fresca al centro nelle ${FRESH_HOURS} h seguenti: ${value}`;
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
