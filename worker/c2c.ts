/**
 * `GET /c2c/routes/<id>/outings`: le uscite più recenti con traccia GPS di un itinerario Camptocamp.org, per la
 * scheda dello scialpinismo. L'API di Camptocamp è pubblica ma rifiuta le chiamate dal browser di origini non
 * sue (risponde 400 "… not allowed"), quindi la chiamata parte da qui (decisione dell'utente, 2026-12-09).
 *
 * Carico tenuto basso: solo su richiesta (clic su un itinerario), al più MAX_TRACKS uscite (1 elenco +
 * MAX_TRACKS dettagli), risposta in cache CACHE_S secondi, User-Agent che identifica il progetto.
 * Le uscite sono contenuto personale CC BY-NC-ND 3.0: la traccia passa così com'è (solo in lon/lat, quote
 * tolte, 5 decimali), con autore, licenza e link alla cronologia. Solo origini ammesse.
 */
import { corsHeaders, type Env } from './patProxy';

export const C2C_API = 'https://api.camptocamp.org';
export const MAX_TRACKS = 3;
const LIST_LIMIT = 30;
const CACHE_S = 86_400;
const TIMEOUT_MS = 8000;
const UA = 'alpine-earth-3d (mappa personale; scheda itinerari, poche richieste in cache)';
const PATH = /^\/c2c\/routes\/(\d{1,9})\/outings$/;

export interface OutingTrack {
  id: number;
  title: string;
  date: string;
  author: string;
  license: string;
  url: string;
  history: string;
  coordinates: [number, number][][];
}

interface C2cDoc {
  document_id: number;
  date_start?: string;
  author?: { name?: string };
  locales?: { title?: string }[];
  license?: { id?: string; attribution_url?: string };
  geometry?: { has_geom_detail?: boolean; geom_detail?: string | null };
}

const R = 6378137;
const round5 = (v: number) => Math.round(v * 1e5) / 1e5;
/** EPSG:3857 → [lon, lat]. */
export const toLonLat = (x: number, y: number): [number, number] => [round5((x / R) * (180 / Math.PI)), round5((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI))];

/** geom_detail (stringa GeoJSON in EPSG:3857, LineString o MultiLineString, con quota e tempo) → linee lon/lat. */
export function trackLines(geomDetail: string): [number, number][][] {
  const g = JSON.parse(geomDetail) as { type: string; coordinates: number[][] | number[][][] };
  const parts = (g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : []) as number[][][];
  return parts.filter((p) => p.length >= 2).map((p) => p.map((c) => toLonLat(c[0], c[1])));
}

export async function handleC2c(req: Request, env: Env, fetchFn: typeof fetch = fetch, cache: Cache | null = typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  const json = (body: unknown, status: number, cacheable = false) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': cacheable ? `public, max-age=${CACHE_S}` : 'no-store' },
    });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return json({ error: 'metodo non ammesso' }, 405);
  if (!cors['Access-Control-Allow-Origin']) return json({ error: 'origine non ammessa' }, 403);
  const m = PATH.exec(new URL(req.url).pathname);
  if (!m) return json({ error: 'percorso non valido' }, 404);
  const routeId = Number(m[1]);

  // Cache condivisa fra le origini: la chiave non dipende dall'Origin, le intestazioni CORS si rimettono dopo.
  const key = new Request(`https://c2c-cache.invalid/routes/${routeId}/outings`);
  const hit = await cache?.match(key);
  if (hit) return json(await hit.json(), 200, true);

  const get = async (path: string): Promise<unknown> => {
    const res = await fetchFn(`${C2C_API}${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  let body: { routeId: number; total: number; withTrack: number; outings: OutingTrack[] };
  try {
    const list = (await get(`/outings?r=${routeId}&limit=${LIST_LIMIT}&pl=it`)) as { total: number; documents: C2cDoc[] };
    const tracked = list.documents.filter((d) => d.geometry?.has_geom_detail);
    const details = (await Promise.all(tracked.slice(0, MAX_TRACKS).map((d) => get(`/outings/${d.document_id}`)))) as C2cDoc[];
    const outings: OutingTrack[] = [];
    for (const d of details) {
      if (!d.geometry?.geom_detail || !d.license?.id) continue;
      const coordinates = trackLines(d.geometry.geom_detail);
      if (!coordinates.length) continue;
      outings.push({
        id: d.document_id,
        title: d.locales?.[0]?.title ?? '',
        date: d.date_start ?? '',
        author: d.author?.name ?? '',
        license: d.license.id,
        url: `https://www.camptocamp.org/outings/${d.document_id}/it`,
        history: d.license.attribution_url ?? `https://www.camptocamp.org/outings/history/${d.document_id}/it`,
        coordinates,
      });
    }
    body = { routeId, total: list.total, withTrack: tracked.length, outings };
  } catch {
    return json({ error: 'Camptocamp non raggiungibile' }, 502);
  }
  await cache?.put(key, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_S}` } }));
  return json(body, 200, true);
}
