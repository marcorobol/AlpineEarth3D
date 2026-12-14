/**
 * Cloudflare Worker: proxy CORS minimale per il WMS true ortofoto FVG 2017-2020 (IRDAT, Regione Friuli Venezia Giulia).
 *
 * Il servizio è pubblico (GetCapabilities: Fees/AccessConstraints NONE; metadati del dataset: CC BY 4.0) ma non invia
 * intestazioni CORS. Come patProxy.ts inoltra SOLO GetMap del layer trueorto_FVG_1720 in EPSG:3857, tessere ≤ 512 px:
 * non è un proxy aperto e non aggiunge credenziali. Vedi SOURCES.md.
 */
import { corsHeaders, type Env } from './patProxy';

export const FVG_UPSTREAM = 'https://irdat-ortofoto.regione.fvg.it/geoserver/ortofoto/ows';
export const FVG_PATH = '/fvg/wms';
const FVG_LAYER = 'trueorto_FVG_1720';
const MAX_TILE_PX = 512;
/** Le ortofoto 2017-2020 non cambiano. */
const CACHE_TTL_S = 7 * 24 * 3600;

/** Messaggio d'errore se la richiesta non è una GetMap ammessa, altrimenti null. */
export function fvgRejectReason(url: URL): string | null {
  if (url.pathname !== FVG_PATH) return 'percorso non ammesso';
  const q = new Map([...url.searchParams].map(([k, v]) => [k.toUpperCase(), v]));
  if (q.get('SERVICE')?.toUpperCase() !== 'WMS') return 'SERVICE deve essere WMS';
  if (q.get('REQUEST') !== 'GetMap') return 'solo REQUEST=GetMap';
  if (q.get('LAYERS') !== FVG_LAYER) return 'layer non ammesso';
  if (q.get('CRS') !== 'EPSG:3857') return 'solo CRS=EPSG:3857';
  for (const k of ['WIDTH', 'HEIGHT']) {
    const n = Number(q.get(k));
    if (!Number.isInteger(n) || n < 1 || n > MAX_TILE_PX) return `${k} fuori limite`;
  }
  return null;
}

export async function handleFvg(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });
  const url = new URL(req.url);
  const reason = fvgRejectReason(url);
  if (reason) return new Response(reason, { status: 400, headers: cors });
  const upstream = await fetchFn(`${FVG_UPSTREAM}${url.search}`, { cf: { cacheEverything: true, cacheTtl: CACHE_TTL_S } } as RequestInit);
  const headers = new Headers(cors);
  for (const k of ['Content-Type', 'Content-Length']) {
    const v = upstream.headers.get(k);
    if (v) headers.set(k, v);
  }
  if (upstream.ok) headers.set('Cache-Control', `public, max-age=${CACHE_TTL_S}`);
  return new Response(upstream.body, { status: upstream.status, headers });
}
