/**
 * Link di condivisione: all'inquadratura di MapLibre (`#zoom/lat/lng/direzione/inclinazione`) si aggiungono, dopo «&»,
 * terreno, strati e traccia scelta. Tutto resta nella parte dopo «#», che il browser non invia a nessun server.
 * Chi apre il link toglie subito la parte aggiunta: MapLibre legge solo l'inquadratura.
 */

/** Interruttori dello stato trasmessi nel link, una lettera ciascuno (presente = acceso). */
export const SHARED_FLAGS = {
  d: 'terrainDsm',
  h: 'hillshade',
  u: 'sun',
  n: 'labels',
  t: 'trails',
  r: 'roads',
  k: 'ski',
  a: 'alpine',
  c: 'contours',
  p: 'slope',
  v: 'snow',
  b: 'wetSnow',
  y: 'avalanche',
  x: 'aspect',
} as const;

export type SharedFlag = (typeof SHARED_FLAGS)[keyof typeof SHARED_FLAGS];

export interface ShareExtra {
  set: string;
  flags: Record<SharedFlag, boolean>;
  sport: string;
  light: string;
  palette: string;
  /** Solo con il sole acceso: giorno (AAAA-MM-GG) e minuti dalla mezzanotte, ora del luogo. */
  sunDay?: string;
  sunMinutes?: number;
  /** Itinerario scelto: `a.<id>` alpinismo, `s.<id>` scialpinismo Camptocamp, `f.<id>` skitour.fr, `c.<id>` club alpini. */
  route?: string;
  /** Traccia propria scelta, [lng, lat]. */
  track?: [number, number][];
  trackName?: string;
  /** Punto scelto, [lat, lng]. */
  pin?: [number, number];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const SCALE = 1e5; // circa 1 m
/** Lunghezza massima della traccia codificata: i messaggi e alcune app tagliano gli indirizzi molto lunghi. */
export const MAX_TRACK_CHARS = 2800;

/** Differenze tra punti consecutivi, zigzag e cifre base 64 a 5 bit: solo caratteri che le chat non alterano. */
export function packTrack(coords: readonly (readonly number[])[]): string {
  let out = '';
  let px = 0;
  let py = 0;
  const push = (v: number): void => {
    let u = v < 0 ? -2 * v - 1 : 2 * v;
    while (u >= 32) {
      out += B64[32 | (u & 31)];
      u = Math.floor(u / 32);
    }
    out += B64[u];
  };
  for (const [lng, lat] of coords) {
    const x = Math.round(lng * SCALE);
    const y = Math.round(lat * SCALE);
    push(x - px);
    push(y - py);
    [px, py] = [x, y];
  }
  return out;
}

export function unpackTrack(s: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  const next = (): number | null => {
    let u = 0;
    let mul = 1;
    for (;;) {
      const d = i < s.length ? B64.indexOf(s[i++]) : -1;
      if (d < 0 || mul > 2 ** 30) return null;
      u += (d & 31) * mul;
      if (d < 32) return u % 2 ? -(u + 1) / 2 : u / 2;
      mul *= 32;
    }
  };
  let x = 0;
  let y = 0;
  while (i < s.length) {
    const dx = next();
    const dy = dx === null ? null : next();
    if (dx === null || dy === null) break;
    x += dx;
    y += dy;
    if (Math.abs(x) > 180 * SCALE || Math.abs(y) > 90 * SCALE) break;
    out.push([x / SCALE, y / SCALE]);
  }
  return out;
}

/** Douglas-Peucker in gradi (longitudine corretta per la latitudine), senza ricorsione. */
function simplify(c: readonly (readonly number[])[], tol: number): [number, number][] {
  const k = Math.cos(((c[0]?.[1] ?? 0) * Math.PI) / 180);
  const keep = new Uint8Array(c.length);
  keep[0] = keep[c.length - 1] = 1;
  const stack: [number, number][] = [[0, c.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = c[a][0] * k;
    const ay = c[a][1];
    const dx = c[b][0] * k - ax;
    const dy = c[b][1] - ay;
    const len = dx * dx + dy * dy;
    let max = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = c[i][0] * k - ax;
      const py = c[i][1] - ay;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > max) [max, at] = [d, i];
    }
    if (at >= 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return c.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}

/** Traccia codificata entro `max` caratteri: si semplifica sempre di più (da ~3 m) finché ci sta. */
export function fitTrack(coords: readonly (readonly number[])[], max = MAX_TRACK_CHARS): string {
  if (coords.length < 2) return '';
  for (let tol = 0.00003; ; tol *= 1.6) {
    const s = packTrack(simplify(coords, tol));
    if (s.length <= max || tol > 1) return s;
  }
}

/** Indirizzo da condividere: `base` senza parametri, inquadratura e parti aggiunte. */
export function buildShareUrl(base: string, viewHash: string, x: ShareExtra): string {
  const q = new URLSearchParams();
  q.set('s', x.set);
  q.set('l', Object.entries(SHARED_FLAGS).filter(([, f]) => x.flags[f]).map(([k]) => k).join(''));
  q.set('sp', x.sport);
  q.set('li', x.light);
  q.set('pl', x.palette);
  if (x.flags.sun && x.sunDay !== undefined && x.sunMinutes !== undefined) {
    q.set('d', x.sunDay);
    q.set('m', String(Math.round(x.sunMinutes)));
  }
  if (x.route) q.set('r', x.route);
  if (x.pin) q.set('pt', x.pin.map((v) => v.toFixed(5)).join(','));
  const tr = x.track ? fitTrack(x.track) : '';
  if (tr) {
    q.set('tr', tr);
    if (x.trackName) q.set('tn', x.trackName.slice(0, 80));
  }
  return `${base}${viewHash || '#'}&${q.toString()}`;
}

/** Divide l'hash ricevuto in inquadratura (per MapLibre) e parti aggiunte; `extra` null se non ce ne sono. */
export function parseShareHash(hash: string): { view: string; extra: Partial<ShareExtra> | null } {
  const at = hash.indexOf('&');
  if (at < 0) return { view: hash, extra: null };
  const view = hash.slice(0, at) === '#' ? '' : hash.slice(0, at);
  const q = new URLSearchParams(hash.slice(at + 1));
  const x: Partial<ShareExtra> = {};
  const text = (k: string): string | undefined => q.get(k) ?? undefined;
  x.set = text('s');
  x.sport = text('sp');
  x.light = text('li');
  x.palette = text('pl');
  const l = q.get('l');
  if (l !== null) x.flags = Object.fromEntries(Object.entries(SHARED_FLAGS).map(([k, f]) => [f, l.includes(k)])) as Record<SharedFlag, boolean>;
  const d = q.get('d');
  const m = Number(q.get('m') ?? NaN);
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && m >= 0 && m < 1440) [x.sunDay, x.sunMinutes] = [d, m];
  const r = q.get('r');
  if (r && /^[asfc]\.\d{1,12}$/.test(r)) x.route = r;
  const pt = /^(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)$/.exec(q.get('pt') ?? '');
  if (pt && Math.abs(+pt[1]) <= 90 && Math.abs(+pt[2]) <= 180) x.pin = [+pt[1], +pt[2]];
  const tr = q.get('tr');
  if (tr && tr.length <= 20_000) {
    const track = unpackTrack(tr);
    if (track.length > 1) [x.track, x.trackName] = [track, q.get('tn')?.slice(0, 80) ?? undefined];
  }
  return { view, extra: x };
}
