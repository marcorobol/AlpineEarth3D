/**
 * Traccia in diretta. L'app Android crea una sessione (senza account né codici), invia i punti con il segreto ricevuto
 * e condivide il link di sola lettura. Sessioni di 24 ore in un Durable Object con SQLite, cancellate alla scadenza.
 * Limiti contro l'abuso delle quote gratuite: sessioni attive, creazioni per indirizzo, punti per sessione.
 *   POST   /live/session                       → { id, token, until }
 *   POST   /live/session/<id>/points           Authorization: Bearer <token>, [[istante, lat, lon, quota]]
 *   DELETE /live/session/<id>                  Authorization
 *   GET    /live/view/<id>                     → { until, points }
 *   GET    /l/<id>                             pagina del link condiviso: apre l'app Android o il sito
 *   GET    /.well-known/assetlinks.json        dichiara che quei link sono dell'app
 */
import { validPoint, type LivePoint } from '../src/live/track';
import { corsHeaders, type Env as CorsEnv } from './patProxy';

export const SESSION_MS = 24 * 3_600_000;
/** Il codice nel link: 12 caratteri (o i 32 esadecimali della prima versione dell'app). */
export const CODE = '[A-Za-z0-9]{12}|[0-9a-f]{32}';
const ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const MAX_SESSIONS = 30;
const MAX_PER_HOUR = 5;
const MAX_POINTS = 20_000;
const MAX_BATCH = 500;

interface Sql {
  exec(query: string, ...values: unknown[]): { toArray(): Record<string, number | string | null>[] };
}

export type Env = CorsEnv & {
  /** Indirizzo dell'app web, con la barra finale. */
  APP_URL?: string;
  /** Impronta SHA-256 del certificato con cui è firmata l'app Android. */
  APP_CERT_SHA256?: string;
  /** Indirizzo del Worker dei link corti (segui.ts), senza barra finale. */
  LINK_BASE?: string;
  LIVE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
};

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const hex = (bytes: number): string => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Codice casuale di 12 caratteri leggibili (circa 70 bit); i byte che sbilancerebbero le lettere si scartano. */
export function shortCode(): string {
  let out = '';
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < ALPHABET.length * Math.floor(256 / ALPHABET.length) && out.length < 12) out += ALPHABET[b % ALPHABET.length];
  }
  return out;
}

/** Confronto che non si ferma al primo carattere diverso. */
function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}

/** Via le sessioni scadute e i loro punti. */
export function clean(sql: Sql, now: number): void {
  for (const { id } of sql.exec('SELECT id FROM sessions WHERE until < ?', now).toArray()) sql.exec('DELETE FROM track WHERE session = ?', id);
  sql.exec('DELETE FROM sessions WHERE until < ?', now);
}

/** La logica, separata dall'oggetto di Cloudflare per poterla provare. */
export function serve(req: Request, sql: Sql, now: number, body?: unknown, recent: number[] = [], linkBase?: string): Response {
  const path = new URL(req.url).pathname;
  if (path === '/live/session' && req.method === 'POST') {
    clean(sql, now);
    const hour = recent.filter((t) => t > now - 3_600_000);
    const [{ n }] = sql.exec('SELECT COUNT(*) AS n FROM sessions').toArray();
    if (hour.length >= MAX_PER_HOUR || Number(n) >= MAX_SESSIONS) return json({ errore: 'troppe dirette in corso: riprova più tardi' }, 429);
    recent.splice(0, recent.length, ...hour, now);
    const id = shortCode();
    const token = hex(24);
    const until = now + SESSION_MS;
    sql.exec('INSERT INTO sessions (id, token, until) VALUES (?, ?, ?)', id, token, until);
    return json({ id, token, until, link: linkBase ? `${linkBase}/${id}` : undefined });
  }
  const m = new RegExp(`^/live/(session|view)/(${CODE})(/points)?$`).exec(path);
  if (!m) return json({ errore: 'richiesta non ammessa' }, 404);
  const [, kind, id, points] = m;
  const [row] = sql.exec('SELECT token, until FROM sessions WHERE id = ? AND until >= ?', id, now).toArray();
  if (!row) return json({ errore: 'diretta scaduta o interrotta' }, 404);
  if (kind === 'view') {
    if (req.method !== 'GET' || points) return json({ errore: 'richiesta non ammessa' }, 404);
    const track = sql
      .exec('SELECT t, lat, lon, alt FROM track WHERE session = ? ORDER BY t LIMIT ?', id, MAX_POINTS)
      .toArray()
      .map((p): LivePoint => [Number(p.t), Number(p.lat), Number(p.lon), p.alt === null ? null : Number(p.alt)]);
    return json({ until: Number(row.until), points: track });
  }
  if (!same(req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '', String(row.token))) return json({ errore: 'non autorizzato' }, 401);
  if (req.method === 'DELETE' && !points) {
    sql.exec('DELETE FROM track WHERE session = ?', id);
    sql.exec('DELETE FROM sessions WHERE id = ?', id);
    return json({ ok: true });
  }
  if (req.method !== 'POST' || !points) return json({ errore: 'richiesta non ammessa' }, 404);
  if (!Array.isArray(body) || body.length > MAX_BATCH) return json({ errore: 'elenco non valido' }, 400);
  const [{ n }] = sql.exec('SELECT COUNT(*) AS n FROM track WHERE session = ?', id).toArray();
  const valid = body.map((p) => (Array.isArray(p) ? validPoint(p[1], p[2], p[0], p[3], now) : null)).filter((p) => p !== null);
  const room = valid.slice(0, Math.max(0, MAX_POINTS - Number(n)));
  for (const p of room) sql.exec('INSERT OR REPLACE INTO track (session, t, lat, lon, alt) VALUES (?, ?, ?, ?, ?)', id, ...p);
  return json({ ok: true, presi: room.length });
}

interface State {
  storage: { sql: Sql; setAlarm(time: number): Promise<void> | void };
}

export class LiveTracks {
  private readonly sql: Sql;
  /** Creazioni recenti per indirizzo, solo in memoria (non si conservano indirizzi). */
  private readonly created = new Map<string, number[]>();

  constructor(
    private readonly state: State,
    private readonly env: Env = {},
  ) {
    this.sql = state.storage.sql;
    // Le tabelle del primo prototipo (una sola chiave) non servono più.
    this.sql.exec('DROP TABLE IF EXISTS points');
    this.sql.exec('DROP TABLE IF EXISTS shares');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, token TEXT, until INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS track (session TEXT, t INTEGER, lat REAL, lon REAL, alt REAL, PRIMARY KEY (session, t)) WITHOUT ROWID');
  }

  async fetch(req: Request): Promise<Response> {
    const body: unknown = req.method === 'POST' ? await req.json().catch(() => undefined) : undefined;
    const address = req.headers.get('CF-Connecting-IP') ?? '';
    const recent = this.created.get(address) ?? [];
    this.created.set(address, recent);
    const res = serve(req, this.sql, Date.now(), body, recent, this.env.LINK_BASE);
    // La sveglia cancella i punti alla scadenza anche se nessuno chiama più.
    if (new URL(req.url).pathname === '/live/session' && res.status === 200) await this.state.storage.setAlarm(Date.now() + SESSION_MS + 60_000);
    return res;
  }

  alarm(): void {
    clean(this.sql, Date.now());
  }
}

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** La pagina del link condiviso: anteprima con il logo per le chat, poi il sito (se Android non ha già aperto l'app). */
export function linkPage(id: string, app: string): Response {
  const target = `${app}?live=${id}`;
  const title = 'Seguimi in diretta su Alpine Earth 3D';
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta property="og:title" content="${title}"><meta property="og:description" content="La mia traccia sulla mappa 3D delle Alpi, aggiornata mentre cammino."><meta property="og:image" content="${escape(app)}icons/icon-512.png"><meta http-equiv="refresh" content="0; url=${escape(target)}"></head><body><p><a href="${escape(target)}">Apri la traccia</a></p></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export function assetLinks(certificate: string | undefined): Response {
  if (!certificate) return json([], 404);
  return json([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'org.alpineearth3d.app', sha256_cert_fingerprints: [certificate] } }]);
}

export async function handleLive(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (path === '/.well-known/assetlinks.json') return assetLinks(env.APP_CERT_SHA256);
  const link = new RegExp(`^/l/(${CODE})$`).exec(path);
  if (link) return env.APP_URL ? linkPage(link[1], env.APP_URL) : json({ errore: 'non configurato' }, 503);
  const cors: Record<string, string> = corsHeaders(req.headers.get('Origin'), env);
  if (cors['Access-Control-Allow-Origin']) {
    cors['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    cors['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const res = env.LIVE ? await env.LIVE.get(env.LIVE.idFromName('dirette')).fetch(req) : json({ errore: 'diretta non configurata' }, 503);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}
