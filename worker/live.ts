/**
 * Traccia in diretta. Il telefono del titolare invia i punti (chiave LIVE_KEY, secret), che stanno in un Durable Object
 * con SQLite; chi ha un link di visione (identificativo casuale, con scadenza) legge i punti da quando il link è stato
 * creato. I punti più vecchi di 48 ore si cancellano.
 *   GET    /live/point?lat=&lon=&time=&alt=   Authorization: Bearer <chiave> (o ?k=)  → registra un punto
 *   POST   /live/share?ore=24                 Authorization                           → { id, until }
 *   DELETE /live/share/<id>                   Authorization
 *   GET    /live/view/<id>?da=<ms>            → { until, points }
 */
import { parsePoint, validPoint, type LivePoint } from '../src/live/track';
import { corsHeaders, type Env as CorsEnv } from './patProxy';

const KEEP_MS = 48 * 3_600_000;
const MAX_HOURS = 48;
const MAX_POINTS = 20_000;
const MAX_BATCH = 500;

interface Sql {
  exec(query: string, ...values: unknown[]): { toArray(): Record<string, number | string | null>[] };
}

export type Env = CorsEnv & { LIVE_KEY?: string; LIVE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } } };

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Confronto che non si ferma al primo carattere diverso. */
function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}

/** La logica, separata dall'oggetto di Cloudflare per poterla provare. */
export function serve(req: Request, sql: Sql, now: number, body?: unknown): Response {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path === '/live/point') {
    const point = parsePoint(url.searchParams, now);
    if (!point) return json({ errore: 'punto non valido' }, 400);
    sql.exec('INSERT OR REPLACE INTO points (t, lat, lon, alt) VALUES (?, ?, ?, ?)', ...point);
    sql.exec('DELETE FROM points WHERE t < ?', now - KEEP_MS);
    return json({ ok: true });
  }
  if (path === '/live/points' && req.method === 'POST') {
    // A blocchi dall'app: [[istante, lat, lon, quota]].
    if (!Array.isArray(body) || body.length > MAX_BATCH) return json({ errore: 'elenco non valido' }, 400);
    const points = body.map((p) => (Array.isArray(p) ? validPoint(p[1], p[2], p[0], p[3], now) : null));
    for (const p of points) if (p) sql.exec('INSERT OR REPLACE INTO points (t, lat, lon, alt) VALUES (?, ?, ?, ?)', ...p);
    sql.exec('DELETE FROM points WHERE t < ?', now - KEEP_MS);
    return json({ ok: true, presi: points.filter(Boolean).length });
  }
  if (path === '/live/share' && req.method === 'POST') {
    const hours = Math.min(MAX_HOURS, Math.max(1, Number(url.searchParams.get('ore')) || 24));
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const until = now + hours * 3_600_000;
    sql.exec('DELETE FROM shares WHERE until < ?', now);
    // Dieci minuti prima: si può creare il link subito dopo essere partiti.
    sql.exec('INSERT INTO shares (id, since, until) VALUES (?, ?, ?)', id, now - 600_000, until);
    return json({ id, until });
  }
  const share = /^\/live\/(share|view)\/([0-9a-f]{32})$/.exec(path);
  if (share?.[1] === 'share' && req.method === 'DELETE') {
    sql.exec('DELETE FROM shares WHERE id = ?', share[2]);
    return json({ ok: true });
  }
  if (share?.[1] === 'view' && req.method === 'GET') {
    const [row] = sql.exec('SELECT since, until FROM shares WHERE id = ? AND until >= ?', share[2], now).toArray();
    if (!row) return json({ errore: 'link scaduto o interrotto' }, 404);
    const from = Math.max(Number(row.since), Number(url.searchParams.get('da')) || 0);
    const points = sql
      .exec('SELECT t, lat, lon, alt FROM points WHERE t > ? ORDER BY t LIMIT ?', from, MAX_POINTS)
      .toArray()
      .map((p): LivePoint => [Number(p.t), Number(p.lat), Number(p.lon), p.alt === null ? null : Number(p.alt)]);
    return json({ until: Number(row.until), points });
  }
  return json({ errore: 'richiesta non ammessa' }, 404);
}

export class LiveTracks {
  private readonly sql: Sql;

  constructor(state: { storage: { sql: Sql } }) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS points (t INTEGER PRIMARY KEY, lat REAL, lon REAL, alt REAL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, since INTEGER, until INTEGER)');
  }

  async fetch(req: Request): Promise<Response> {
    const body: unknown = req.method === 'POST' ? await req.json().catch(() => undefined) : undefined;
    return serve(req, this.sql, Date.now(), body);
  }
}

export async function handleLive(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const cors: Record<string, string> = corsHeaders(req.headers.get('Origin'), env);
  if (cors['Access-Control-Allow-Origin']) {
    cors['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    cors['Access-Control-Allow-Headers'] = 'Authorization';
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const answer = async (): Promise<Response> => {
    if (!env.LIVE || !env.LIVE_KEY) return json({ errore: 'diretta non configurata' }, 503);
    // La visione non chiede la chiave: l'identificativo casuale del link è il permesso.
    if (!url.pathname.startsWith('/live/view/')) {
      const given = req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? url.searchParams.get('k') ?? '';
      if (!same(given, env.LIVE_KEY)) return json({ errore: 'chiave non valida' }, 401);
    }
    return env.LIVE.get(env.LIVE.idFromName('titolare')).fetch(req);
  };
  const res = await answer();
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}
