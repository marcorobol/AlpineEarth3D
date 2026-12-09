/**
 * "Scarica questa zona" (uso offline, fase B): elenca le tessere delle fonti visibili nell'area
 * della vista e le chiede una per una. Le salva il service worker, come quelle viste navigando:
 * qui si fa solo la richiesta, con un limite di velocità per server.
 *
 * Escluso il "Satellite del giorno": ogni tessera consuma la quota Copernicus gratuita.
 */
import type { Map as MapLibreMap, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import { imageryById, MAPTERHORN, S2_RECENT_ID, type ImagerySource } from '../config/sources';
import { CASCADE_PROTOCOL, cascadeUrl, parseCascadeUrl, realTileUrl, type CascadeTiles } from '../map/cascade';
import { CONTOURS_SOURCE_ID } from '../map/contours';
import { LABELS_SOURCE_ID } from '../map/labels';
import { HILLSHADE_SOURCE_ID, SLOPE_SOURCE_ID, TERRAIN_SOURCE_ID } from '../map/style';
import { COVERAGE_SOURCE_ID } from '../map/terrainCoverage';
import { HD_PROTOCOL } from '../dem/hdProtocol';
import { resolvePatUrl } from '../lib/patUrl';
import { TILE_CACHE_NAME } from './offline';
import { cappedMaxZoom, countTiles, expandTemplate, HOST_LIMITS, hostOf, tileJobs, type DownloadSource, type LngLatBox, type TileJob } from './tiles';

/** Terreno HD calcolato nel browser: scaricarne una tessera scarica i dati da cui nasce. */
export interface HdTiler {
  tile(z: number, x: number, y: number): Promise<ArrayBuffer>;
}

export interface DownloadEnv {
  /** DEM HD del protocollo (`hddem`, `hddsm`), se esiste. */
  hd(protocol: string): HdTiler | undefined;
  /** Foto aeree a cascata (src/map/cascade.ts): le tessere coperte dalle fonti sopra non si scaricano. */
  cascade?: CascadeTiles;
}

/** Richieste contemporanee in tutto. */
const CONCURRENCY = 6;
/**
 * Intervallo minimo tra due richieste allo stesso server: 75 ms = 800 al minuto, sotto il limite
 * di 1200/min di swisstopo (il più stretto pubblicato tra le fonti, vedi SOURCES.md).
 */
const HOST_INTERVAL_MS = 75;
/** Pesi medi di ripiego (IPOTESI) quando nella cache non ci sono ancora tessere di quel server. */
const FALLBACK_BYTES = { raster256: 25_000, raster512: 120_000, vector: 50_000, hd: 150_000 };

const DIRECT = /^https?:\/\//;
/** Sorgenti escluse dalla cache offline (src/sw/policy.ts non le elenca). */
export const NOT_CACHED = /^https:\/\/ibasemaps-api\.arcgis\.com\//;
const WHITE_MASK = 'whitemask://';
const PAT_MASK = 'patmask://';

export interface PlannedSource extends DownloadSource {
  label: string;
  count: number;
  /** Byte stimati per tessera. */
  avgBytes: number;
  /** Livello massimo ridotto per stare nei limiti del server (HOST_LIMITS), se ridotto. */
  limitedTo?: number;
}

export interface DownloadPlan {
  box: LngLatBox;
  mapZoom: number;
  sources: PlannedSource[];
  glyphs: string[];
  total: number;
  estimatedBytes: number;
}

/** Sorgenti usate da strati visibili (più il terreno), come fonti scaricabili. */
export async function sourcesFromStyle(style: StyleSpecification, env: DownloadEnv): Promise<PlannedSource[]> {
  const used = new Set<string>();
  for (const l of style.layers) {
    if (!('source' in l) || typeof l.source !== 'string') continue;
    if (l.layout && 'visibility' in l.layout && l.layout.visibility === 'none') continue;
    used.add(l.source);
  }
  if (style.terrain?.source) used.add(style.terrain.source);

  const out: PlannedSource[] = [];
  const seen = new Set<string>();
  for (const id of [TERRAIN_SOURCE_ID, ...used]) {
    if (!used.has(id)) continue;
    if (id === S2_RECENT_ID) continue;
    const spec = style.sources[id];
    const src = spec ? await toDownloadSource(id, spec, env) : null;
    if (!src || src.template.includes('/s2/') || seen.has(src.template)) continue;
    seen.add(src.template);
    out.push(src);
  }
  return out;
}

const NAMES: Record<string, string> = {
  [CONTOURS_SOURCE_ID]: 'Curve di livello (terreno Mapterhorn)',
  [COVERAGE_SOURCE_ID]: 'Aree del terreno',
  [TERRAIN_SOURCE_ID]: 'Terreno',
  [HILLSHADE_SOURCE_ID]: 'Terreno',
  [SLOPE_SOURCE_ID]: 'Terreno nudo per le pendenze',
  [LABELS_SOURCE_ID]: 'Nomi',
};

function labelFor(id: string): string {
  if (NAMES[id]) return NAMES[id];
  try {
    return imageryById(id).label;
  } catch {
    return id;
  }
}

async function toDownloadSource(id: string, spec: SourceSpecification, env: DownloadEnv): Promise<PlannedSource | null> {
  if (spec.type !== 'raster' && spec.type !== 'raster-dem' && spec.type !== 'vector') return null;
  const base = {
    id,
    label: labelFor(id),
    minzoom: spec.minzoom ?? 0,
    maxzoom: spec.maxzoom ?? 22,
    tileSize: spec.type === 'vector' ? 512 : (spec.tileSize ?? 512),
    bounds: spec.bounds as LngLatBox | undefined,
    count: 0,
    avgBytes: 0,
  };
  // Curve di livello: calcolate nel browser dalle tessere Mapterhorn, che sono ciò che va salvato.
  if (id === CONTOURS_SOURCE_ID) {
    return { ...base, kind: 'url', template: MAPTERHORN.tiles[0], minzoom: 5, maxzoom: MAPTERHORN.maxzoom, tileSize: 512, bounds: undefined };
  }
  // Le pendenze usano sempre il DTM: con il DSM visibile va scaricato anche il terreno nudo.
  if (id === SLOPE_SOURCE_ID) {
    return env.hd(HD_PROTOCOL) ? { ...base, kind: 'hd', template: HD_PROTOCOL } : null;
  }
  let tiles = spec.tiles;
  if (!tiles && spec.url) {
    // TileJSON (nomi OpenFreeMap, aree Mapterhorn): passa dal service worker, quindi resta salvato.
    try {
      const tj = (await (await fetch(spec.url)).json()) as { tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: LngLatBox };
      tiles = tj.tiles;
      if (tj.minzoom !== undefined) base.minzoom = tj.minzoom;
      if (tj.maxzoom !== undefined) base.maxzoom = tj.maxzoom;
      if (tj.bounds) base.bounds = tj.bounds;
    } catch {
      return null;
    }
  }
  const t = tiles?.[0];
  if (!t) return null;
  if (t.startsWith(`${CASCADE_PROTOCOL}://`)) return cascadeSource(base, t, env);
  const proto = /^([a-z-]+):\/\/(?=\{z\})/.exec(t)?.[1];
  if (proto && env.hd(proto)) return { ...base, kind: 'hd', template: proto, tileSize: base.tileSize };
  // Il service worker non salva le tessere Esri (contratto: cache solo entro le 24 h delle intestazioni HTTP).
  // Niente import da src/sw/policy: sw.js deve restare un unico script (test di coerenza in esri.test.ts).
  if (NOT_CACHED.test(t)) return null;
  if (DIRECT.test(t) || t.startsWith(WHITE_MASK) || t.startsWith(PAT_MASK)) return { ...base, kind: 'url', template: t };
  return null;
}

const sourceOf = (id: string): ImagerySource | undefined => {
  try {
    return imageryById(id);
  } catch {
    return undefined;
  }
};

/**
 * Fonte a cascata. Le fonti sopra che non si salvano (Esri) offline non ci sarebbero: si tolgono dall'elenco,
 * così sotto di loro si scarica Sentinel-2.
 */
function cascadeSource(base: Omit<PlannedSource, 'kind' | 'template'>, t: string, env: DownloadEnv): PlannedSource | null {
  const req = parseCascadeUrl(expandTemplate(t, 0, 0, 0));
  const s = req && sourceOf(req.id);
  if (!req || !s || !env.cascade || NOT_CACHED.test(s.tiles[0])) return null;
  const above = req.above.filter((id) => {
    const a = sourceOf(id);
    return a && !NOT_CACHED.test(a.tiles[0]);
  });
  return { ...base, kind: 'cascade', template: cascadeUrl(s.id, above) };
}

/** URL reale che il protocollo della mappa chiederà per questa tessera. */
export function jobUrl(job: TileJob): string {
  if (job.source.kind === 'cascade') {
    const req = parseCascadeUrl(expandTemplate(job.source.template, job.z, job.x, job.y));
    const s = req && sourceOf(req.id);
    return s ? realTileUrl(s, job.z, job.x, job.y) : '';
  }
  const u = expandTemplate(job.source.template, job.z, job.x, job.y);
  if (u.startsWith(WHITE_MASK)) return u.slice(WHITE_MASK.length);
  if (u.startsWith(PAT_MASK)) return resolvePatUrl(u.slice(PAT_MASK.length), location.origin, import.meta.env.VITE_PAT_WMS_PROXY).href;
  return u;
}

/** Caratteri dei nomi (alfabeto latino esteso) per le famiglie usate dagli strati visibili. */
export function glyphUrls(style: StyleSpecification): string[] {
  if (!style.glyphs) return [];
  const stacks = new Set<string>();
  for (const l of style.layers) {
    if (l.type !== 'symbol' || l.layout?.visibility === 'none') continue;
    const f = l.layout?.['text-font'];
    if (Array.isArray(f) && f.every((x) => typeof x === 'string')) stacks.add(f.join(','));
  }
  return [...stacks].flatMap((s) => ['0-255', '256-511'].map((r) => style.glyphs!.replace('{fontstack}', s).replace('{range}', r)));
}

/** Peso medio delle tessere già salvate per server (fino a 25 per server), per la stima. */
async function measuredAvgBytes(): Promise<Map<string, number>> {
  const sums = new Map<string, { n: number; b: number }>();
  try {
    const cache = await caches.open(TILE_CACHE_NAME);
    for (const req of await cache.keys()) {
      const host = new URL(req.url).host;
      const s = sums.get(host) ?? { n: 0, b: 0 };
      if (s.n >= 25) continue;
      const res = await cache.match(req);
      const len = Number(res?.headers.get('content-length')) || (res ? (await res.blob()).size : 0);
      if (len > 0) sums.set(host, { n: s.n + 1, b: s.b + len });
    }
  } catch {
    // nessuna cache: si usano i valori di ripiego
  }
  return new Map([...sums].map(([h, s]) => [h, s.b / s.n]));
}

function fallbackBytes(src: DownloadSource, isVector: boolean): number {
  if (src.kind === 'hd') return FALLBACK_BYTES.hd;
  if (isVector) return FALLBACK_BYTES.vector;
  return src.tileSize <= 256 ? FALLBACK_BYTES.raster256 : FALLBACK_BYTES.raster512;
}

export async function planDownload(map: MapLibreMap, box: LngLatBox, mapZoom: number, env: DownloadEnv): Promise<DownloadPlan> {
  const style = map.getStyle();
  const sources = await sourcesFromStyle(style, env);
  const avg = await measuredAvgBytes();
  const glyphs = glyphUrls(style);
  for (const s of sources) {
    const host = s.kind !== 'hd' ? safeHost(jobUrl({ source: s, z: 10, x: 0, y: 0 })) : '';
    s.avgBytes = avg.get(host) ?? fallbackBytes(s, style.sources[s.id]?.type === 'vector');
    const limit = HOST_LIMITS[host];
    if (limit) {
      // Server con un limite per download (OpenFreeMap): meno dettaglio per quella fonte, non per le altre.
      const reserved = glyphs.filter((g) => hostOf(g) === host).length;
      const top = cappedMaxZoom(s, box, mapZoom, s.avgBytes, limit, reserved);
      if (top === null) s.maxzoom = -1;
      else if (top < Math.min(s.maxzoom, mapZoom + (s.tileSize <= 256 ? 1 : 0))) {
        s.maxzoom = top;
        s.limitedTo = top;
      }
    }
    s.count = s.maxzoom < 0 ? 0 : countTiles(s, box, mapZoom);
  }
  const kept = sources.filter((s) => s.count > 0);
  const total = kept.reduce((n, s) => n + s.count, 0) + glyphs.length;
  return { box, mapZoom, sources: kept, glyphs, total, estimatedBytes: kept.reduce((b, s) => b + s.count * s.avgBytes, 0) };
}

function safeHost(u: string): string {
  try {
    return new URL(u).host;
  } catch {
    return '';
  }
}

export interface DownloadProgress {
  done: number;
  total: number;
  failed: number;
  bytes: number;
}

/** Scarica il piano. Le tessere già salvate e fresche arrivano subito dal service worker. */
export async function runDownload(plan: DownloadPlan, env: DownloadEnv, signal: AbortSignal, onProgress: (p: DownloadProgress) => void): Promise<DownloadProgress> {
  const p: DownloadProgress = { done: 0, total: plan.total, failed: 0, bytes: 0 };
  const nextAt = new Map<string, number>();
  // Server con limiti per download (HOST_LIMITS): richieste contemporanee e peso reale.
  const inFlight = new Map<string, number>();
  const hostBytes = new Map<string, number>();
  const acquire = async (host: string): Promise<void> => {
    const max = HOST_LIMITS[host]?.maxParallel ?? Infinity;
    while ((inFlight.get(host) ?? 0) >= max) await new Promise((r) => setTimeout(r, 20));
    inFlight.set(host, (inFlight.get(host) ?? 0) + 1);
  };
  const release = (host: string): void => void inFlight.set(host, (inFlight.get(host) ?? 1) - 1);
  const wait = async (host: string): Promise<void> => {
    const now = performance.now();
    const at = Math.max(now, nextAt.get(host) ?? 0);
    nextAt.set(host, at + HOST_INTERVAL_MS);
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };
  /** Richiesta con i limiti per server; la risposta torna già letta (per contarne il peso). */
  const limitedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = safeHost(url);
    const limit = HOST_LIMITS[host];
    const overLimit = () => Boolean(limit && (hostBytes.get(host) ?? 0) >= limit.maxBytes);
    // Oltre il peso ammesso dal server ci si ferma per quel server (la stima del piano può sbagliare);
    // si ricontrolla dopo le attese, perché intanto altre richieste possono averlo superato.
    if (overLimit()) throw new Error('limite del server');
    await acquire(host);
    try {
      await wait(host);
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      if (overLimit()) throw new Error('limite del server');
      const res = await fetch(url, { ...init, signal });
      const blob = await res.blob();
      p.bytes += blob.size;
      if (limit) hostBytes.set(host, (hostBytes.get(host) ?? 0) + blob.size);
      return new Response(blob, { status: res.status, statusText: res.statusText, headers: res.headers });
    } finally {
      release(host);
    }
  };
  const fetchUrl = async (url: string): Promise<void> => {
    const res = await limitedFetch(url);
    // 404 = "qui non c'è nulla": salvato anche quello, non è un errore.
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
  };
  const one = async (job: TileJob): Promise<void> => {
    if (job.source.kind === 'hd') {
      await wait('hd');
      const data = await env.hd(job.source.template)?.tile(job.z, job.x, job.y);
      p.bytes += data?.byteLength ?? 0;
    } else if (job.source.kind === 'cascade') {
      // Le richieste (anche quelle alle fonti sopra) passano dai limiti per server e dal service worker.
      const req = parseCascadeUrl(expandTemplate(job.source.template, job.z, job.x, job.y));
      if (req && env.cascade) await env.cascade.resolve(req, { signal, fetchFn: limitedFetch });
    } else await fetchUrl(jobUrl(job));
  };

  const queue: (() => Promise<void>)[] = plan.glyphs.map((g) => () => fetchUrl(g));
  const jobs = tileJobs(plan.sources, plan.box, plan.mapZoom);
  const next = (): (() => Promise<void>) | undefined => {
    const q = queue.shift();
    if (q) return q;
    const j = jobs.next();
    return j.done ? undefined : () => one(j.value);
  };
  let lastReport = 0;
  const worker = async (): Promise<void> => {
    for (let task = next(); task && !signal.aborted; task = next()) {
      try {
        await task();
      } catch {
        if (!signal.aborted) p.failed++;
      }
      p.done++;
      const now = performance.now();
      if (now - lastReport > 200 || p.done === p.total) {
        lastReport = now;
        onProgress({ ...p });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  onProgress({ ...p });
  return p;
}
