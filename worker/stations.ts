/**
 * `GET /stations`: il file delle stazioni meteo di valanghe.report (ultima misura di ciascuna), che non dà le
 * intestazioni CORS. Passa così com'è, salvo i codici di accesso presenti in alcuni indirizzi (dell'accordo Euregio,
 * non nostri), che si tolgono. Cache di 10 minuti. Solo origini ammesse.
 */
import { corsHeaders, type Env } from './patProxy';

export const STATIONS_URL = 'https://valanghe.report/eaws_weather_stations/linea.geojson';
const CACHE_S = 600;
const UA = 'alpine-earth-3d (mappa personale; stazioni meteo, una richiesta ogni 10 minuti in cache)';

export const withoutTokens = (body: string): string => body.replace(/([?&]token=)[^"&\\]*/g, '$1');

export async function handleStations(req: Request, env: Env, fetchFn: typeof fetch = fetch, cache: Cache | null = typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('Metodo non ammesso', { status: 405, headers: cors });
  const key = new Request(STATIONS_URL);
  let upstream = await cache?.match(key);
  if (!upstream) {
    const res = await fetchFn(STATIONS_URL, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (!res?.ok) return new Response('Stazioni non disponibili', { status: 502, headers: { ...cors, 'Cache-Control': 'no-store' } });
    upstream = new Response(withoutTokens(await res.text()), { headers: { 'Content-Type': 'application/geo+json', 'Cache-Control': `public, max-age=${CACHE_S}` } });
    await cache?.put(key, upstream.clone());
  }
  return new Response(upstream.body, { headers: { ...cors, 'Content-Type': 'application/geo+json', 'Cache-Control': `public, max-age=${CACHE_S}` } });
}
