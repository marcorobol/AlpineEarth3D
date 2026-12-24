/**
 * Neve dai prodotti Copernicus Land Monitoring Service (HR-S&I), tramite la Process API del Copernicus Data Space con la
 * stessa credenziale di /s2/ (secret del Worker). Provato il 2026-12-24: dati aggiornati al giorno prima sul Sella.
 *   GET /snow/latest?c=snow|wet&lon=&lat=   → { date } ultimo passaggio nei dintorni (null se nessuno di recente)
 *   GET /snow/{snow|wet}/AAAA-MM-GG/{z}/{x}/{y}.png?v=<SNOW_VERSION>   tessera 512 px, passaggi fino a quella data
 * Quota CDSE condivisa con il satellite (10.000 richieste al mese): tessere da 512, zoom 8–12, solo Alpi, solo origini
 * ammesse, cache sul bordo.
 */
import { corsHeaders } from './patProxy';
import { getToken, PROCESS_URL, resetTokenCache, tileBbox3857, tileBboxLonLat, type Env } from './s2';
import { SNOW_BOUNDS, SNOW_PRODUCTS, SNOW_VERSION, type SnowKind } from '../src/snow/snowProducts';

export const CATALOG_URL = 'https://sh.dataspace.copernicus.eu/api/v1/catalog/1.0.0/search';
export const MIN_Z = 8;
export const MAX_Z = 12;
/** Passaggi considerati: fino a tanti giorni prima della data (orbite e nuvole lasciano buchi). */
const MOSAIC_DAYS = 6;
const LATEST_DAYS = 14;

/**
 * Un passaggio copre solo parte di una tessera: componendo «il più recente sopra» il suo «nessun dato» nascondeva i
 * passaggi precedenti (Brenta e Lagorai vuoti, misurato il 2026-12-24). Si prendono tutti i passaggi e per ogni pixel
 * il più recente che ha un valore (255 = nessun dato).
 */
const firstValid = (band: string): string => `function pick(samples) {
  for (var i = 0; i < samples.length; i++) if (samples[i].dataMask && samples[i].${band} !== 255) return samples[i].${band};
  return 255;
}`;
/** Classi del prodotto radar: 110 neve bagnata; 200 e 250 ombra o deformazione radar, 220 bosco (non osservabile). */
const WET = `//VERSION=3
function setup() { return { input: ["WSM", "dataMask"], output: { bands: 4, sampleType: "UINT8" }, mosaicking: "ORBIT" }; }
${firstValid('WSM')}
function evaluatePixel(samples) {
  var v = pick(samples);
  if (v === 110) return [0, 100, 255, 215];
  if (v === 200 || v === 220 || v === 250) return [175, 180, 190, 165];
  return [0, 0, 0, 0];
}`;
/** Frazione di neve 0–100 %; 205 nuvole (solo se nessun passaggio della settimana vede il suolo). */
const COVER = `//VERSION=3
function setup() { return { input: ["FSCOG", "dataMask"], output: { bands: 4, sampleType: "UINT8" }, mosaicking: "ORBIT" }; }
function evaluatePixel(samples) {
  var v = 255;
  for (var i = 0; i < samples.length; i++) {
    var s = samples[i];
    if (!s.dataMask || s.FSCOG === 255) continue;
    v = s.FSCOG;
    if (v !== 205) break;
  }
  if (v === 205) return [255, 180, 0, 90];
  if (v === 0 || v > 100) return [0, 0, 0, 0];
  return [210 - v, 250 - v * 0.4, 255, 25 + v * 0.95];
}`;
const EVAL: Record<SnowKind, string> = { wet: WET, snow: COVER };

const R = 20037508.342789244;
const day = (d: Date): string => d.toISOString().slice(0, 10);
const daysBefore = (date: string, n: number): string => day(new Date(Date.parse(`${date}T00:00:00Z`) - n * 86_400_000));

export interface SnowTile {
  kind: SnowKind;
  date: string;
  z: number;
  x: number;
  y: number;
}

export function parseSnowPath(pathname: string, today = new Date()): SnowTile | string {
  const m = /^\/snow\/(snow|wet)\/(\d{4}-\d{2}-\d{2})\/(\d{1,2})\/(\d+)\/(\d+)\.png$/.exec(pathname);
  if (!m) return 'percorso non valido';
  const [, kind, date, zs, xs, ys] = m;
  // Solo date recenti: ogni data diversa è una richiesta nuova sulla quota.
  if (Number.isNaN(Date.parse(date)) || date > day(today) || date < daysBefore(day(today), LATEST_DAYS)) return 'data fuori intervallo';
  const z = Number(zs);
  const x = Number(xs);
  const y = Number(ys);
  if (z < MIN_Z || z > MAX_Z) return `zoom ammesso ${MIN_Z}–${MAX_Z}`;
  if (x >= 2 ** z || y >= 2 ** z) return 'tessera inesistente';
  const [w, s, e, n] = tileBboxLonLat(z, x, y);
  if (e < SNOW_BOUNDS[0] || w > SNOW_BOUNDS[2] || n < SNOW_BOUNDS[1] || s > SNOW_BOUNDS[3]) return 'fuori dalle Alpi';
  return { kind: kind as SnowKind, date, z, x, y };
}

export function snowBody(t: SnowTile): unknown {
  // Riquadro in metri Web Mercator, limitato al mondo.
  const bbox = tileBbox3857(t.z, t.x, t.y).map((v) => Math.max(-R, Math.min(R, v)));
  return {
    input: {
      bounds: { bbox, properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/3857' } },
      data: [{ type: `byoc-${SNOW_PRODUCTS[t.kind].collection}`, dataFilter: { timeRange: { from: `${daysBefore(t.date, MOSAIC_DAYS)}T00:00:00Z`, to: `${t.date}T23:59:59Z` }, mosaickingOrder: 'mostRecent' } }],
    },
    output: { width: 512, height: 512, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
    evalscript: EVAL[t.kind],
  };
}

const edgeCache = (): Cache | undefined => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;

export async function handleSnow(req: Request, env: Env, fetchFn: typeof fetch = fetch, today = new Date()): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  const text = (msg: string, status: number): Response => new Response(msg, { status, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return text('metodo non ammesso', 405);
  if (!cors['Access-Control-Allow-Origin']) return text('origine non ammessa', 403);
  if (!env.CDSE_CLIENT_ID || !env.CDSE_CLIENT_SECRET) return text('credenziali CDSE non configurate', 503);

  const url = new URL(req.url);
  const latest = url.pathname === '/snow/latest';
  let tile: SnowTile | null = null;
  let where: { kind: SnowKind; lon: number; lat: number } | null = null;
  if (latest) {
    const kind = url.searchParams.get('c');
    // Posizione arrotondata a mezzo grado: poche richieste diverse, buona cache.
    const lon = Math.round(Number(url.searchParams.get('lon') ?? NaN) * 2) / 2;
    const lat = Math.round(Number(url.searchParams.get('lat') ?? NaN) * 2) / 2;
    if ((kind !== 'snow' && kind !== 'wet') || !(lon >= SNOW_BOUNDS[0] && lon <= SNOW_BOUNDS[2] && lat >= SNOW_BOUNDS[1] && lat <= SNOW_BOUNDS[3])) return text('richiesta non valida', 400);
    where = { kind, lon, lat };
  } else {
    const t = parseSnowPath(url.pathname, today);
    if (typeof t === 'string') return text(t, 400);
    if (url.search !== `?v=${SNOW_VERSION}`) return text(`serve ?v=${SNOW_VERSION}`, 400);
    tile = t;
  }

  const cacheKey = new Request(latest ? `${url.origin}/snow/latest?c=${where!.kind}&lon=${where!.lon}&lat=${where!.lat}&d=${day(today)}` : url.href);
  const cache = edgeCache();
  const hit = await cache?.match(cacheKey);
  if (hit) {
    const headers = new Headers(hit.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(hit.body, { status: hit.status, headers });
  }

  let access: string;
  try {
    access = await getToken(env, fetchFn);
  } catch (e) {
    return text(String(e), 502);
  }
  const auth = { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' };
  const call = (): Promise<Response> =>
    tile
      ? fetchFn(PROCESS_URL, { method: 'POST', headers: { ...auth, Accept: 'image/png' }, body: JSON.stringify(snowBody(tile)) })
      : fetchFn(CATALOG_URL, {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ collections: [`byoc-${SNOW_PRODUCTS[where!.kind].collection}`], bbox: [where!.lon - 0.25, where!.lat - 0.25, where!.lon + 0.25, where!.lat + 0.25], datetime: `${daysBefore(day(today), LATEST_DAYS)}T00:00:00Z/${day(today)}T23:59:59Z`, limit: 100 }),
        });
  let upstream = await call();
  if (upstream.status >= 500) upstream = await call();
  if (!upstream.ok) {
    if (upstream.status === 401) resetTokenCache();
    return text(`Sentinel Hub ${upstream.status}: ${(await upstream.text()).slice(0, 300)}`, upstream.status === 429 ? 429 : 502);
  }

  let body: ArrayBuffer | string;
  if (tile) body = await upstream.arrayBuffer();
  else {
    const found = (await upstream.json()) as { features?: { properties: { datetime: string } }[] };
    const dates = (found.features ?? []).map((f) => f.properties.datetime.slice(0, 10)).sort();
    body = JSON.stringify({ date: dates.at(-1) ?? null });
  }
  // Oggi e ieri possono ancora ricevere passaggi: cache più breve.
  const maxAge = !tile ? 3 * 3600 : tile.date < daysBefore(day(today), 2) ? 7 * 86_400 : 6 * 3600;
  const headers = new Headers({ 'Content-Type': tile ? 'image/png' : 'application/json', 'Cache-Control': `public, max-age=${maxAge}` });
  if (cache) await cache.put(cacheKey, new Response(body, { headers }));
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(body, { status: 200, headers });
}
