/** Geometria di un percorso per il profilo: ritaglio nelle tessere, ricucitura dei pezzi, campionamento. Funzioni pure. */
export type LngLat = [number, number];
export type Line = LngLat[];

/**
 * Parte di una spezzata (coordinate di tessera) dentro il quadrato [0, extent]; `outside` dice da che lati esce
 * (spostamenti di tessera dx, dy), per seguire il percorso nelle tessere vicine.
 */
export function clipLine(line: { x: number; y: number }[], extent: number): { parts: [number, number][][]; outside: [number, number][] } {
  const parts: [number, number][][] = [];
  const outside = new Set<string>();
  for (const p of line) {
    const dx = p.x < 0 ? -1 : p.x > extent ? 1 : 0;
    const dy = p.y < 0 ? -1 : p.y > extent ? 1 : 0;
    if (dx || dy) outside.add(`${dx},${dy}`);
  }
  let open: [number, number][] | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    // Liang–Barsky: tratto di a→b (t in [t0, t1]) dentro il quadrato.
    let t0 = 0;
    let t1 = 1;
    const clip = (p: number, q: number): boolean => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      return t0 <= t1;
    };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (!(clip(-dx, a.x) && clip(dx, extent - a.x) && clip(-dy, a.y) && clip(dy, extent - a.y))) {
      open = null;
      continue;
    }
    const at = (t: number): [number, number] => [a.x + dx * t, a.y + dy * t];
    if (!open || t0 > 0) parts.push((open = [at(t0)]));
    open.push(at(t1));
    if (t1 < 1) open = null;
  }
  return { parts, outside: [...outside].map((s) => s.split(',').map(Number) as [number, number]) };
}

export function metres(a: LngLat, b: LngLat): number {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * 111_320 * k, (b[1] - a[1]) * 111_320);
}

export const lineLength = (l: Line): number => l.slice(1).reduce((s, p, i) => s + metres(l[i], p), 0);

/**
 * Unisce i pezzi che si toccano agli estremi (entro `gap` metri) e restituisce le catene, dalla più lunga. Ai bivi la
 * catena prosegue per un ramo solo: gli altri restano catene a sé (varianti).
 */
export function chain(pieces: Line[], gap = 12): Line[] {
  const rest = pieces.filter((p) => p.length > 1).sort((a, b) => lineLength(b) - lineLength(a));
  const out: Line[] = [];
  while (rest.length) {
    let line = rest.shift()!;
    for (let grown = true; grown; ) {
      grown = false;
      for (let i = 0; i < rest.length; i++) {
        const p = rest[i];
        const head = line[0];
        const tail = line[line.length - 1];
        const first = p[0];
        const last = p[p.length - 1];
        const next = metres(tail, first) <= gap ? line.concat(p.slice(1)) : metres(tail, last) <= gap ? line.concat([...p].reverse().slice(1)) : metres(head, last) <= gap ? p.concat(line.slice(1)) : metres(head, first) <= gap ? [...p].reverse().concat(line.slice(1)) : null;
        if (!next) continue;
        line = next;
        rest.splice(i, 1);
        grown = true;
        break;
      }
    }
    out.push(line);
  }
  return out.sort((a, b) => lineLength(b) - lineLength(a));
}

export interface Along {
  at: LngLat;
  /** Metri dall'inizio. */
  d: number;
}

/** Punti ogni `step` metri lungo la linea (al più `max`: passo più lungo per i percorsi lunghi), estremi compresi. */
export function resample(line: Line, step = 20, max = 1200): Along[] {
  const total = lineLength(line);
  if (line.length < 2 || total === 0) return [];
  const n = Math.min(max - 1, Math.max(1, Math.ceil(total / step)));
  const out: Along[] = [];
  let i = 1;
  let done = 0;
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (i < line.length - 1 && done + metres(line[i - 1], line[i]) < d) done += metres(line[i - 1], line[i++]);
    const seg = metres(line[i - 1], line[i]) || 1;
    const t = Math.min(1, Math.max(0, (d - done) / seg));
    out.push({ at: [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t], d });
  }
  return out;
}

/** Salita e discesa, ignorando le oscillazioni sotto `threshold` metri (rumore del terreno). */
export function climb(elevations: number[], threshold = 5): { up: number; down: number } {
  let up = 0;
  let down = 0;
  let ref = elevations[0];
  for (const e of elevations) {
    if (Math.abs(e - ref) < threshold) continue;
    if (e > ref) up += e - ref;
    else down += ref - e;
    ref = e;
  }
  return { up, down };
}
