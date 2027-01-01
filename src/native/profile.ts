/** Il grafico del dislivello di una registrazione: quota in funzione della distanza percorsa (pause escluse). */
import { lengthKm, type LivePoint } from '../live/track';

const W = 300;
const H = 60;
/** Punti disegnati al più; e dislivello minimo della scala, o il tremolio del GPS sembrerebbe una montagna. */
const MAX_DOTS = 150;
const MIN_RANGE_M = 40;

export interface Profile {
  /** Linea e area sotto, in un riquadro 300×60. */
  line: string;
  area: string;
  min: number;
  max: number;
}

export function altitudeProfile(points: readonly LivePoint[]): Profile | null {
  const known: [number, number][] = [];
  let km = 0;
  points.forEach((p, i) => {
    if (i > 0) km += lengthKm([points[i - 1], p]);
    if (p[3] !== null) known.push([km, p[3]]);
  });
  const total = known.at(-1)?.[0] ?? 0;
  if (known.length < 2 || total === 0) return null;
  const step = Math.max(1, Math.ceil(known.length / MAX_DOTS));
  const dots = known.filter((_, i) => i % step === 0 || i === known.length - 1);
  const altitudes = known.map(([, alt]) => alt);
  const min = Math.min(...altitudes);
  const max = Math.max(...altitudes);
  const range = Math.max(MIN_RANGE_M, max - min);
  const line = dots.map(([d, alt], i) => `${i ? 'L' : 'M'}${((d / total) * W).toFixed(1)} ${(H - 2 - ((alt - min) / range) * (H - 4)).toFixed(1)}`).join('');
  return { line, area: `${line}L${W} ${H}L0 ${H}Z`, min, max };
}

export function profileSvg(p: Profile): string {
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Quota lungo il percorso, da ${p.min} a ${p.max} metri"><path d="${p.area}" fill="rgba(210,24,107,0.14)"/><path d="${p.line}" fill="none" stroke="#d2186b" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
