/** Traccia in diretta: punti e loro lettura, codice puro usato dall'app e dal Worker (worker/live.ts). */

/** [istante (ms), lat, lon, quota (m) o null] */
export type LivePoint = [number, number, number, number | null];

/** Oltre questa distanza di tempo tra due punti la linea non si unisce: è un'altra uscita o una pausa lunga. */
export const GAP_MS = 2 * 3_600_000;

const num = (v: string | null): number | null => (v !== null && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/** Un punto controllato, o null. Anche quelli rimasti in coda senza segnale, purché recenti e non nel futuro. */
export function validPoint(lat: unknown, lon: unknown, time: unknown, alt: unknown, now: number): LivePoint | null {
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!ok(lat) || !ok(lon) || !ok(time) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || time > now + 600_000 || time < now - 48 * 3_600_000) return null;
  return [time, lat, lon, ok(alt) && alt > -500 && alt < 9000 ? Math.round(alt) : null];
}

/** Il punto dai parametri di GPSLogger (`lat`, `lon`, `time` ISO, `alt`); null se non valido. */
export const parsePoint = (q: URLSearchParams, now: number): LivePoint | null => validPoint(num(q.get('lat')), num(q.get('lon')), Date.parse(q.get('time') ?? ''), num(q.get('alt')), now);

/** I tratti continui, come coordinate [lon, lat]. */
export function segments(points: readonly LivePoint[]): [number, number][][] {
  const out: [number, number][][] = [];
  points.forEach((p, i) => {
    if (i === 0 || p[0] - points[i - 1][0] > GAP_MS) out.push([]);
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
