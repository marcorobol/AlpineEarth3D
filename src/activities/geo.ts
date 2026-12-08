/** Misure e semplificazione delle tracce importate (funzioni pure). */
import type { TrackPoint } from './track';

const R = 6_371_008.8;
const RAD = Math.PI / 180;

export function haversineM(a: readonly number[], b: readonly number[]): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function lengthM(points: readonly (readonly number[])[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversineM(points[i - 1], points[i]);
  return d;
}

/**
 * Dislivello positivo con una banda morta di `threshold` metri (filtro a isteresi): la quota filtrata si muove solo
 * quando quella registrata esce dalla banda, così il rumore della quota GPS (±5–10 m) non si somma. Con quote
 * barometriche il valore resta vicino a quello dei dispositivi; con quote GPS è una stima. NaN se non ci sono quote.
 */
export function elevationGainM(points: readonly TrackPoint[], threshold = 4): number {
  const half = threshold / 2;
  let gain = 0;
  let f = NaN;
  for (const p of points) {
    const z = p[2];
    if (!Number.isFinite(z)) continue;
    if (!Number.isFinite(f)) f = z;
    else if (z > f + half) {
      gain += z - half - f;
      f = z - half;
    } else if (z < f - half) f = z + half;
  }
  return Number.isFinite(f) ? gain : NaN;
}

/**
 * Tempo in movimento: somma degli intervalli in cui si va ad almeno 0,5 m/s, ignorando pause oltre 5 minuti
 * (stima simile, non uguale, a quella di Strava). 0 se la traccia non ha tempi.
 */
export function movingTimeS(points: readonly TrackPoint[]): number {
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const dt = (points[i][3] - points[i - 1][3]) / 1000;
    if (!(dt > 0) || dt > 300) continue;
    if (haversineM(points[i - 1], points[i]) / dt >= 0.5) s += dt;
  }
  return s;
}

/**
 * Douglas-Peucker con tolleranza in metri (proiezione equirettangolare locale: errore trascurabile sulla scala di
 * un'attività). Iterativo, per tracce di decine di migliaia di punti. Restituisce [lng, lat].
 */
export function simplify(points: readonly (readonly number[])[], toleranceM = 5): [number, number][] {
  const n = points.length;
  if (n <= 2) return points.map((p) => [p[0], p[1]]);
  const lat0 = points[0][1] * RAD;
  const kx = Math.cos(lat0) * R * RAD;
  const ky = R * RAD;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = points[i][0] * kx;
    y[i] = points[i][1] * ky;
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const tol2 = toleranceM * toleranceM;
  const stack: number[] = [0, n - 1];
  while (stack.length) {
    const last = stack.pop()!;
    const first = stack.pop()!;
    const ax = x[first];
    const ay = y[first];
    const dx = x[last] - ax;
    const dy = y[last] - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = -1;
    let idx = -1;
    for (let i = first + 1; i < last; i++) {
      let px = x[i] - ax;
      let py = y[i] - ay;
      if (len2 > 0) {
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        px -= t * dx;
        py -= t * dy;
      }
      const d = px * px + py * py;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol2) {
      keep[idx] = 1;
      stack.push(first, idx, idx, last);
    }
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push([points[i][0], points[i][1]]);
  return out;
}
