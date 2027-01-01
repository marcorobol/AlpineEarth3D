/** Traccia in diretta: punti e loro lettura, codice puro usato dall'app e dal Worker (worker/live.ts). */

/** [istante (ms), lat, lon, quota (m) o null, 1 se è il primo dopo una pausa] */
export type LivePoint = [number, number, number, number | null, 1?];

/** Oltre questa distanza di tempo tra due punti la linea non si unisce: è un'altra uscita o una pausa lunga. */
export const GAP_MS = 2 * 3_600_000;

/** Un punto controllato, o null. Anche quelli rimasti in coda senza segnale, purché recenti e non nel futuro. */
export function validPoint(lat: unknown, lon: unknown, time: unknown, alt: unknown, now: number): LivePoint | null {
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!ok(lat) || !ok(lon) || !ok(time) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || time > now + 600_000 || time < now - 48 * 3_600_000) return null;
  return [time, lat, lon, ok(alt) && alt > -500 && alt < 9000 ? Math.round(alt) : null];
}

const newSegment = (points: readonly LivePoint[], i: number): boolean => i === 0 || points[i][4] === 1 || points[i][0] - points[i - 1][0] > GAP_MS;

/** Tempo registrato, senza pause. */
export function movingMs(points: readonly LivePoint[]): number {
  let ms = 0;
  for (let i = 1; i < points.length; i++) if (!newSegment(points, i)) ms += points[i][0] - points[i - 1][0];
  return ms;
}

/** Metri saliti: si conta da 5 m in su, perché la quota del GPS trema di qualche metro. */
export function ascentM(points: readonly LivePoint[]): number {
  let up = 0;
  let base: number | null = null;
  points.forEach((p, i) => {
    const alt = p[3];
    if (alt === null) return;
    if (base === null || newSegment(points, i)) base = alt;
    else if (alt - base >= 5) {
      up += alt - base;
      base = alt;
    } else if (base - alt >= 5) base = alt;
  });
  return up;
}

/** I tratti continui, come coordinate [lon, lat]. */
export function segments(points: readonly LivePoint[]): [number, number][][] {
  const out: [number, number][][] = [];
  points.forEach((p, i) => {
    if (newSegment(points, i)) out.push([]);
    out.at(-1)!.push([p[2], p[1]]);
  });
  return out;
}

export function lengthKm(points: readonly LivePoint[]): number {
  let km = 0;
  for (const seg of segments(points)) {
    for (let i = 1; i < seg.length; i++) {
      const [a, b] = [seg[i - 1], seg[i]];
      km += Math.hypot((b[0] - a[0]) * 111.32 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 111);
    }
  }
  return km;
}

export function ago(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  return min < 1 ? 'adesso' : min < 60 ? `${min} min fa` : `${Math.floor(min / 60)} h ${min % 60} min fa`;
}
