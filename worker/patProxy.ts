/**
 * Cloudflare Worker: proxy CORS minimale per il WMS ortofoto PAT 2015.
 *
 * Il servizio PAT è pubblico (GetCapabilities: Fees/AccessConstraints NONE, licenza
 * CC BY 2.5 IT) ma non invia intestazioni CORS, che WebGL richiede per le texture.
 * Il Worker inoltra SOLO richieste GetMap del layer ecw-rgb-2015 in EPSG:3857 con
 * tessere ≤ 512 px: non è un proxy aperto e non aggiunge credenziali. Vedi SOURCES.md.
 */

export const UPSTREAM = 'https://siat.provincia.tn.it/geoserver/stem';
export const ALLOWED_PATH = '/ecw-rgb-2015/wms';
const MAX_TILE_PX = 512;
/** Cache sul bordo Cloudflare: le ortofoto 2015 non cambiano; riduce il carico sul server PAT. */
const CACHE_TTL_S = 7 * 24 * 3600;

export interface Env {
  /** Origini ammesse separate da virgola, es. "https://marcorobol.github.io,http://localhost:5173". */
  ALLOWED_ORIGINS?: string;
}

export function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const h: Record<string, string> = { Vary: 'Origin' };
  if (origin && allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
  }
  return h;
}

/** Restituisce un messaggio d'errore se la richiesta non è una GetMap ammessa, altrimenti null. */
export function rejectReason(url: URL): string | null {
  if (url.pathname !== ALLOWED_PATH) return 'percorso non ammesso';
  const q = new Map([...url.searchParams].map(([k, v]) => [k.toUpperCase(), v]));
  if (q.get('SERVICE')?.toUpperCase() !== 'WMS') return 'SERVICE deve essere WMS';
  if (q.get('REQUEST') !== 'GetMap') return 'solo REQUEST=GetMap';
  if (q.get('LAYERS') !== 'ecw-rgb-2015') return 'layer non ammesso';
  if (q.get('CRS') !== 'EPSG:3857') return 'solo CRS=EPSG:3857';
  for (const k of ['WIDTH', 'HEIGHT']) {
    const n = Number(q.get(k));
    if (!Number.isInteger(n) || n < 1 || n > MAX_TILE_PX) return `${k} fuori limite`;
  }
  return null;
}

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });

  const url = new URL(req.url);
  const reason = rejectReason(url);
  if (reason) return new Response(reason, { status: 400, headers: cors });

  const upstream = await fetchFn(`${UPSTREAM}${url.pathname}${url.search}`, {
    // Proprietà specifica di Cloudflare (ignorata altrove).
    cf: { cacheEverything: true, cacheTtl: CACHE_TTL_S },
  } as RequestInit);
  const headers = new Headers(cors);
  for (const k of ['Content-Type', 'Content-Length']) {
    const v = upstream.headers.get(k);
    if (v) headers.set(k, v);
  }
  if (upstream.ok) headers.set('Cache-Control', `public, max-age=${CACHE_TTL_S}`);
  return new Response(upstream.body, { status: upstream.status, headers });
}

export default { fetch: (req: Request, env: Env) => handle(req, env) };
