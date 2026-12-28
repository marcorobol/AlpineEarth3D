/**
 * Archivi DEM PMTiles da un bucket Cloudflare R2: `GET /dem/<id>.pmtiles` con intestazione Range.
 * Solo nomi in DEM_ARCHIVES e solo da origini ammesse (come /s2/): i dati sono CC BY 4.0, ma le
 * letture R2 consumano la quota gratuita dell'account.
 */
import { CLUB_SKI_ARCHIVE } from '../src/config/clubSki';
import { TN_DSM_ARCHIVES } from '../src/config/demArchives';
import { OSM_TRAILS_ARCHIVE } from '../src/config/osmTrails';
import { C2C_ALPINE_ARCHIVE, C2C_SKITOURS_ARCHIVE, SKITOUR_FR_ARCHIVE } from '../src/config/skitourFr';
import { corsHeaders, type Env as PatEnv } from './patProxy';

/**
 * Archivi pubblicabili: le zone DSM di src/config/demArchives.ts (scripts/pack-pmtiles.ts) e le tessere
 * vettoriali dei sentieri OSM (scripts/build-trail-tiles.ts, ODbL) e delle tracce dei topo skitour.fr
 * (scripts/build-skitour-tiles.ts, CC BY-SA 4.0).
 */
export const DEM_ARCHIVES: readonly string[] = [...TN_DSM_ARCHIVES, OSM_TRAILS_ARCHIVE, SKITOUR_FR_ARCHIVE, C2C_SKITOURS_ARCHIVE, C2C_ALPINE_ARCHIVE, CLUB_SKI_ARCHIVE];
/** Nomi delle creste OSM (GeoJSON piccolo, ~1 MB) servito dallo stesso bucket: `GET /dem/ridges-alps.geojson`. */
export const RIDGES_FILE = 'ridges-alps';

/** Sottoinsieme dell'API R2 usato qui (evita la dipendenza da @cloudflare/workers-types). */
export interface R2Like {
  get(key: string, options?: { range?: { offset: number; length?: number } | { suffix: number } }): Promise<R2BodyLike | null>;
  head(key: string): Promise<{ size: number; httpEtag: string } | null>;
}
export interface R2BodyLike {
  body: ReadableStream | null;
  size: number;
  httpEtag: string;
}

export interface Env extends PatEnv {
  DEM_BUCKET?: R2Like;
}

export type ByteRange = { offset: number; length?: number } | { suffix: number };

/** Intestazione Range a intervallo singolo → intervallo R2; null = file intero; 'invalid' = 416. */
export function parseRange(h: string | null): ByteRange | null | 'invalid' {
  if (!h) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(h.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  if (m[1] === '') return { suffix: Number(m[2]) };
  const start = Number(m[1]);
  if (m[2] === '') return { offset: start };
  const end = Number(m[2]);
  return end < start ? 'invalid' : { offset: start, length: end - start + 1 };
}

/** Byte effettivi [inizio, fine] dato l'intervallo richiesto e la dimensione del file. */
export function resolveRange(r: ByteRange, size: number): [number, number] | null {
  const [start, end] = 'suffix' in r ? [Math.max(0, size - r.suffix), size - 1] : [r.offset, Math.min(size - 1, r.length === undefined ? size - 1 : r.offset + r.length - 1)];
  return start > end || start >= size ? null : [start, end];
}

export async function handleDem(req: Request, env: Env): Promise<Response> {
  const cors: Record<string, string> = {
    ...corsHeaders(req.headers.get('Origin'), env),
    'Access-Control-Allow-Headers': 'Range, If-Match',
    'Access-Control-Expose-Headers': 'ETag, Content-Range, Content-Length',
  };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });
  if (!cors['Access-Control-Allow-Origin']) return new Response('origine non ammessa', { status: 403, headers: cors });
  if (!env.DEM_BUCKET) return new Response('bucket DEM non configurato', { status: 503, headers: cors });

  const m = /^\/dem\/([a-z0-9-]+)\.(pmtiles|geojson)$/.exec(new URL(req.url).pathname);
  const geojson = m?.[2] === 'geojson';
  if (!m || (geojson ? m[1] !== RIDGES_FILE : !DEM_ARCHIVES.includes(m[1]))) return new Response('archivio non ammesso', { status: 404, headers: cors });
  const key = `${m[1]}.${m[2]}`;

  const range = parseRange(req.headers.get('Range'));
  if (range === 'invalid') return new Response('Range non valido', { status: 416, headers: cors });
  const head = await env.DEM_BUCKET.head(key);
  if (!head) return new Response('archivio non caricato', { status: 404, headers: cors });
  const bytes = range ? resolveRange(range, head.size) : null;
  if (range && !bytes) return new Response(null, { status: 416, headers: { ...cors, 'Content-Range': `bytes */${head.size}` } });

  const obj = await env.DEM_BUCKET.get(key, bytes ? { range: { offset: bytes[0], length: bytes[1] - bytes[0] + 1 } } : undefined);
  if (!obj) return new Response('archivio non caricato', { status: 404, headers: cors });
  const headers = new Headers({
    ...cors,
    'Content-Type': geojson ? 'application/geo+json' : 'application/vnd.pmtiles',
    ETag: obj.httpEtag,
    'Accept-Ranges': 'bytes',
    // L'archivio si sostituisce di rado; l'ETag permette al lettore di accorgersene.
    'Cache-Control': 'public, max-age=86400',
  });
  if (!bytes) {
    headers.set('Content-Length', String(obj.size));
    return new Response(obj.body, { status: 200, headers });
  }
  headers.set('Content-Range', `bytes ${bytes[0]}-${bytes[1]}/${obj.size}`);
  headers.set('Content-Length', String(bytes[1] - bytes[0] + 1));
  return new Response(obj.body, { status: 206, headers });
}
