/** Giorno e notte sul cursore delle ore del meteo: dall'altezza del sole nel punto guardato. */
import { sunPosition } from '../lib/sun';

export type Light = 'giorno' | 'crepuscolo' | 'notte';
export const LIGHT_COLORS: Record<Light, string> = { giorno: '#f5c542', crepuscolo: '#9b7fa8', notte: '#2b3a5c' };

/** Giorno con il sole sopra l'orizzonte (−0,83°: rifrazione e raggio del disco), crepuscolo civile fino a −6°. */
export function lightAt(time: Date, lat: number, lng: number): Light {
  const { altitude } = sunPosition(time, lat, lng);
  return altitude > -0.833 ? 'giorno' : altitude > -6 ? 'crepuscolo' : 'notte';
}

/**
 * Sfondo del binario del cursore da `from` a `to`, a fasce nette. Il centro della manopola (larga `thumb` px) corre da
 * metà manopola a metà dalla fine: le fasce seguono la stessa corsa.
 */
export function daylightGradient(from: Date, to: Date, lat: number, lng: number, thumb = 18): string {
  const span = to.getTime() - from.getTime();
  if (span <= 0) return LIGHT_COLORS[lightAt(from, lat, lng)];
  const at = (p: number): string => `calc(${thumb / 2}px + ${p.toFixed(4)} * (100% - ${thumb}px))`;
  const stops: string[] = [];
  let current = lightAt(from, lat, lng);
  stops.push(`${LIGHT_COLORS[current]} 0`);
  for (let t = 600_000; t < span; t += 600_000) {
    const next = lightAt(new Date(from.getTime() + t), lat, lng);
    if (next === current) continue;
    stops.push(`${LIGHT_COLORS[current]} ${at(t / span)}`, `${LIGHT_COLORS[next]} ${at(t / span)}`);
    current = next;
  }
  stops.push(`${LIGHT_COLORS[current]} 100%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
