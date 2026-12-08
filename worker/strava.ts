/**
 * Collegamento al proprio profilo Strava (OAuth 2.0). Lo scambio del codice, il rinnovo e la revoca dei token
 * richiedono il client_secret dell'applicazione Strava, che resta nei secret del Worker (STRAVA_CLIENT_ID,
 * STRAVA_CLIENT_SECRET): mai nel browser né in Git. Le attività il browser le chiede direttamente a
 * www.strava.com/api/v3 con il token dell'utente (CORS aperto, misurato il 2026-12-08): il Worker non vede dati.
 *
 * Percorsi (solo da origini ammesse):
 *   GET  /strava/config   → { configured, clientId? }  (il client_id è pubblico: compare nell'URL di autorizzazione)
 *   POST /strava/token    { code }          → token (grant_type=authorization_code)
 *   POST /strava/refresh  { refresh_token } → token (grant_type=refresh_token)
 *   POST /strava/revoke   { token }         → 204 (POST /oauth/revoke con Basic auth)
 * Vedi SOURCES.md (Strava, 2026-12-08).
 */
import { corsHeaders, type Env as BaseEnv } from './patProxy';

export interface Env extends BaseEnv {
  STRAVA_CLIENT_ID?: string;
  STRAVA_CLIENT_SECRET?: string;
}

export const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
export const STRAVA_REVOKE_URL = 'https://www.strava.com/oauth/revoke';
/** Codici e token Strava: esadecimali di 40 caratteri (osservati nella documentazione); margine largo ma niente caratteri strani. */
const TOKEN_RE = /^[A-Za-z0-9._-]{8,200}$/;
const MAX_BODY = 2048;

/** Solo i campi che servono all'app: niente profilo completo dell'atleta nel browser. */
export interface TokenReply {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string };
}

export function pickToken(j: Record<string, unknown>): TokenReply | null {
  if (typeof j.access_token !== 'string' || typeof j.refresh_token !== 'string' || typeof j.expires_at !== 'number') return null;
  const a = j.athlete as { id?: unknown; firstname?: unknown } | undefined;
  return {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: j.expires_at,
    ...(a && typeof a.id === 'number' ? { athlete: { id: a.id, ...(typeof a.firstname === 'string' ? { firstname: a.firstname } : {}) } } : {}),
  };
}

const json = (body: unknown, status: number, cors: Record<string, string>): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function readField(req: Request, field: string): Promise<string | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = (JSON.parse(text) as Record<string, unknown>)[field];
    return typeof v === 'string' && TOKEN_RE.test(v) ? v : null;
  } catch {
    return null;
  }
}

export async function handleStrava(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const cors: Record<string, string> = { ...corsHeaders(req.headers.get('Origin'), env) };
  if (cors['Access-Control-Allow-Origin']) {
    cors['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    cors['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // Il token non deve uscire verso siti non ammessi né essere chiesto senza Origin (script, hotlink).
  if (!cors['Access-Control-Allow-Origin']) return new Response('origine non ammessa', { status: 403, headers: cors });
  const path = new URL(req.url).pathname;
  const configured = Boolean(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);

  if (path === '/strava/config') {
    if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });
    return json(configured ? { configured, clientId: env.STRAVA_CLIENT_ID } : { configured }, 200, cors);
  }
  const action = { '/strava/token': 'token', '/strava/refresh': 'refresh', '/strava/revoke': 'revoke' }[path];
  if (!action) return new Response('percorso non valido', { status: 404, headers: cors });
  if (req.method !== 'POST') return new Response('metodo non ammesso', { status: 405, headers: cors });
  if (!configured) return new Response('Strava non configurato', { status: 503, headers: cors });
  const id = env.STRAVA_CLIENT_ID!;
  const secret = env.STRAVA_CLIENT_SECRET!;

  if (action === 'revoke') {
    const token = await readField(req, 'token');
    if (!token) return new Response('token mancante o non valido', { status: 400, headers: cors });
    const res = await fetchFn(STRAVA_REVOKE_URL, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    });
    return res.ok ? new Response(null, { status: 204, headers: cors }) : new Response(`revoca Strava ${res.status}`, { status: 502, headers: cors });
  }

  const field = action === 'token' ? 'code' : 'refresh_token';
  const value = await readField(req, field);
  if (!value) return new Response(`${field} mancante o non valido`, { status: 400, headers: cors });
  const params = new URLSearchParams(
    action === 'token'
      ? { client_id: id, client_secret: secret, grant_type: 'authorization_code', code: value }
      : { client_id: id, client_secret: secret, grant_type: 'refresh_token', refresh_token: value },
  );
  const res = await fetchFn(STRAVA_TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params });
  if (!res.ok) {
    // 400/401: codice scaduto o già usato, token revocato. Il messaggio di Strava non contiene segreti.
    const msg = (await res.text()).slice(0, 300);
    return new Response(`Strava ${res.status}: ${msg}`, { status: res.status === 429 ? 429 : res.status < 500 ? 401 : 502, headers: cors });
  }
  // Gli ambiti concessi arrivano al browser nel ritorno da Strava (?scope=…), non qui.
  const tok = pickToken((await res.json()) as Record<string, unknown>);
  return tok ? json(tok, 200, cors) : new Response('risposta Strava inattesa', { status: 502, headers: cors });
}
