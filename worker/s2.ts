/**
 * Tessere Sentinel-2 L2A di una data precisa, dal Copernicus Data Space Ecosystem
 * (Sentinel Hub Process API). La credenziale OAuth (client credentials) resta nei
 * secret del Worker (CDSE_CLIENT_ID, CDSE_CLIENT_SECRET): mai nel browser né in Git.
 *
 * Percorso: /s2/AAAA-MM-GG/{z}/{x}/{y}.png?v=<S2_RENDER_VERSION>. Limiti per proteggere la quota gratuita
 * (10.000 richieste/mese): zoom 8–14, solo tessere dentro l'area servita (s2Region.ts, ora tutto il mondo),
 * solo origini ammesse; cache sul bordo dove disponibile e cache lunga nel browser.
 */
import { corsHeaders, type Env as BaseEnv } from './patProxy';
import { S2_REGION, S2_REGION_LABEL } from './s2Region';
import { S2_RENDER_VERSION } from './s2Version';

export interface Env extends BaseEnv {
  CDSE_CLIENT_ID?: string;
  CDSE_CLIENT_SECRET?: string;
}

export const TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token';
export const PROCESS_URL = 'https://sh.dataspace.copernicus.eu/api/v1/process';
export const MIN_Z = 8;
export const MAX_Z = 14;
export const REGION = S2_REGION;
/** Prima data utile di Sentinel-2 (lancio S2A: 2015-06-23). */
const FIRST_DATE = '2015-06-23';
/** Dopo questi giorni l'acquisizione è considerata definitiva: cache lunga. */
const FINAL_AFTER_DAYS = 5;

const R = 20037508.342789244;

export function tileBbox3857(z: number, x: number, y: number): [number, number, number, number] {
  const size = (2 * R) / 2 ** z;
  const minx = -R + x * size;
  const maxy = R - y * size;
  return [minx, maxy - size, minx + size, maxy];
}

export function tileBboxLonLat(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const lon = (i: number) => (i / n) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)];
}

export interface S2Tile {
  date: string;
  z: number;
  x: number;
  y: number;
}

/** Interpreta e valida il percorso; restituisce la tessera o un messaggio d'errore. */
export function parseS2Path(pathname: string, today = new Date()): S2Tile | string {
  const m = /^\/s2\/(\d{4}-\d{2}-\d{2})\/(\d{1,2})\/(\d+)\/(\d+)\.png$/.exec(pathname);
  if (!m) return 'percorso non valido';
  const [, date, zs, xs, ys] = m;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return 'data non valida';
  if (date < FIRST_DATE || d.getTime() > today.getTime()) return 'data fuori intervallo';
  const z = Number(zs);
  const x = Number(xs);
  const y = Number(ys);
  if (z < MIN_Z || z > MAX_Z) return `zoom ammesso ${MIN_Z}–${MAX_Z}`;
  if (x >= 2 ** z || y >= 2 ** z) return 'tessera inesistente';
  const [w, s, e, n] = tileBboxLonLat(z, x, y);
  if (e < REGION[0] || w > REGION[2] || n < REGION[1] || s > REGION[3]) return `fuori dall'${S2_REGION_LABEL}`; // con l'area mondiale non succede: resta come protezione
  return { date, z, x, y };
}

/**
 * Colori naturali (B04, B03, B02) con trasparenza dove non ci sono dati. Curva a radice
 * quadrata invece del guadagno lineare 2,5 degli esempi CDSE: la neve (riflettanza
 * 0,6–1) resta leggibile invece di saturare, le ombre dei versanti nord si schiariscono.
 */
export const EVALSCRIPT = `//VERSION=3
function setup() {
  return { input: ["B02", "B03", "B04", "dataMask"], output: { bands: 4, sampleType: "UINT8" } };
}
function tone(v) {
  return Math.min(1, Math.sqrt(Math.max(0, v * 1.05))) * 255;
}
function evaluatePixel(s) {
  return [tone(s.B04), tone(s.B03), tone(s.B02), 255 * s.dataMask];
}`;

export function processBody(t: S2Tile): unknown {
  return {
    input: {
      bounds: { bbox: tileBbox3857(t.z, t.x, t.y), properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/3857' } },
      data: [
        {
          type: 'sentinel-2-l2a',
          dataFilter: { timeRange: { from: `${t.date}T00:00:00Z`, to: `${t.date}T23:59:59Z` }, mosaickingOrder: 'leastCC' },
        },
      ],
    },
    output: { width: 256, height: 256, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
    evalscript: EVALSCRIPT,
  };
}

let token: { value: string; expiresAt: number } | null = null;

/** Solo per i test. */
export function resetTokenCache(): void {
  token = null;
}

export async function getToken(env: Env, fetchFn: typeof fetch): Promise<string> {
  if (token && Date.now() < token.expiresAt - 60_000) return token.value;
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.CDSE_CLIENT_ID!, client_secret: env.CDSE_CLIENT_SECRET! }),
  });
  if (!res.ok) throw new Error(`token CDSE ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in?: number };
  token = { value: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 600) * 1000 };
  return token.value;
}

function cacheControl(date: string, today: Date): string {
  const ageDays = (today.getTime() - new Date(`${date}T00:00:00Z`).getTime()) / 86_400_000;
  return ageDays > FINAL_AFTER_DAYS ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
}

/** Cache di bordo Cloudflare (`caches.default`); assente fuori da Workers. */
const edgeCache = (): Cache | undefined => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;

export async function handleS2(req: Request, env: Env, fetchFn: typeof fetch = fetch, today = new Date()): Promise<Response> {
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(origin, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });
  // Quota personale: niente richieste da siti non ammessi o senza Origin (hotlink, script).
  if (!cors['Access-Control-Allow-Origin']) return new Response('origine non ammessa', { status: 403, headers: cors });
  if (!env.CDSE_CLIENT_ID || !env.CDSE_CLIENT_SECRET) return new Response('credenziali CDSE non configurate', { status: 503, headers: cors });

  const url = new URL(req.url);
  const tile = parseS2Path(url.pathname, today);
  if (typeof tile === 'string') return new Response(tile, { status: 400, headers: cors });
  // Solo la versione corrente: altri valori aggirerebbero la cache consumando quota.
  if (url.search !== `?v=${S2_RENDER_VERSION}`) return new Response(`serve ?v=${S2_RENDER_VERSION}`, { status: 400, headers: cors });

  const cacheKey = new Request(`${url.origin}${url.pathname}${url.search}`);
  const cache = edgeCache();
  const hit = await cache?.match(cacheKey);
  if (hit) {
    const headers = new Headers(hit.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    headers.set('X-Cache', 'HIT');
    return new Response(hit.body, { status: hit.status, headers });
  }

  let access: string;
  try {
    access = await getToken(env, fetchFn);
  } catch (e) {
    return new Response(String(e), { status: 502, headers: cors });
  }
  const call = () =>
    fetchFn(PROCESS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json', Accept: 'image/png' },
      body: JSON.stringify(processBody(tile)),
    });
  // Errori 5xx momentanei osservati (2 su 97 tessere il 2026-12-06): un solo nuovo tentativo.
  let upstream = await call();
  if (upstream.status >= 500) upstream = await call();
  if (!upstream.ok) {
    if (upstream.status === 401) resetTokenCache();
    const msg = (await upstream.text()).slice(0, 300);
    return new Response(`Sentinel Hub ${upstream.status}: ${msg}`, { status: upstream.status === 429 ? 429 : 502, headers: cors });
  }
  const body = await upstream.arrayBuffer();
  const headers = new Headers({ 'Content-Type': 'image/png', 'Cache-Control': cacheControl(tile.date, today) });
  if (cache) await cache.put(cacheKey, new Response(body, { headers }));
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  headers.set('X-Cache', 'MISS');
  return new Response(body, { status: 200, headers });
}
