/**
 * Regole della cache offline (usate dal service worker, src/sw/sw.ts). Modulo puro e senza
 * dipendenze, così è testabile e finisce dentro sw.js senza parti condivise con l'app.
 */

export const DAY_MS = 86_400_000;
/** Durata delle tessere salvate: oltre, con la rete si riscaricano; senza rete si usano comunque. */
export const TILE_MAX_AGE_MS = 30 * DAY_MS;
/** Sentinel-2 delle date recenti: il Worker le considera provvisorie (cache di 1 ora). */
export const S2_RECENT_MAX_AGE_MS = 3_600_000;
export const S2_PROVISIONAL_DAYS = 5;
/** Tetto di voci nella cache delle tessere (circa 1–1,5 GB con tessere da 20–50 KB): oltre, si tolgono le più vecchie. */
export const TILE_MAX_ENTRIES = 30_000;

export const SHELL_CACHE_PREFIX = 'ae3d-shell-';
export const TILE_CACHE = 'ae3d-tiles-v1';

export interface TileRule {
  /** Durata in cache (ms). */
  maxAgeMs: number;
  /**
   * Il server risponde 404 senza intestazioni CORS (il browser lo vede come errore di rete):
   * a rete attiva quell'errore vale "qui non c'è nulla" e si salva come 404.
   */
  noCors404?: boolean;
}

const HOSTS: { test: (u: URL) => boolean; rule?: Partial<TileRule> }[] = [
  { test: (u) => u.hostname === 'tiles.mapterhorn.com' || u.hostname === 'single-archive-tiles.mapterhorn.com' },
  { test: (u) => u.hostname === 'tiles.maps.eox.at' },
  { test: (u) => /(^|\.)civis\.bz\.it$|(^|\.)buergernetz\.bz\.it$/.test(u.hostname) },
  { test: (u) => u.hostname === 'geoportale.agea.gov.it' && u.pathname.startsWith('/image/') },
  { test: (u) => u.hostname === 'wmts.geo.admin.ch' },
  { test: (u) => u.hostname === 'mapsneu.wien.gv.at', rule: { noCors404: true } },
  { test: (u) => /^wmtsod\d\.bayernwolke\.de$/.test(u.hostname) },
  { test: (u) => u.hostname === 'data.geopf.fr' && u.pathname === '/wmts' },
  // Nomi: tessere vettoriali, TileJSON e caratteri.
  { test: (u) => u.hostname === 'tiles.openfreemap.org' },
  // Cloudflare Worker (ortofoto Trentino, Sentinel-2 del giorno, archivi DSM) e proxy locale di `vite preview`.
  // Non /strava/: configurazione e token non si salvano mai (e le attività arrivano da www.strava.com, non in elenco).
  { test: (u) => u.hostname.endsWith('.workers.dev') && !u.pathname.startsWith('/strava/') && u.pathname !== '/snow/latest' && u.pathname !== '/stations' && u.pathname !== '/tn-snow' && !u.pathname.startsWith('/live/') && !u.pathname.startsWith('/l/') },
  { test: (u) => u.pathname.startsWith('/proxy/pat-wms/') },
  { test: (u) => u.pathname === '/proxy/fvg/wms' || u.pathname === '/cf-worker/fvg/wms' },
];

/**
 * La richiesta chiede di non usare copie salvate. Succede con gli archivi PMTiles sostituiti sul Worker (stesso nome,
 * contenuto nuovo): la libreria `pmtiles` vede un ETag diverso fra intestazione e tessere e richiede con
 * `cache: 'reload'`. Senza questa eccezione il service worker restituiva di nuovo l'intestazione vecchia, la
 * lettura falliva sempre e i sentieri passavano a quelli di base (osservato il 2026-12-09 col nuovo archivio delle
 * Alpi). 'no-store' no: `pmtiles` lo usa sempre con Chrome su Windows, e la cache offline non servirebbe più.
 */
export const wantsFresh = (mode: RequestCache): boolean => mode === 'reload' || mode === 'no-cache';

/** Data di una tessera Sentinel-2 del Worker (`/s2/AAAA-MM-GG/...`), se lo è. */
export function s2Date(u: URL): string | null {
  return /\/s2\/(\d{4}-\d{2}-\d{2})\//.exec(u.pathname)?.[1] ?? null;
}

/** Regola per una richiesta GET, o null se non va salvata (ricerca, catalogo, statistiche…). */
export function tileRule(u: URL, now = Date.now()): TileRule | null {
  const h = HOSTS.find((x) => x.test(u));
  if (!h) return null;
  const date = s2Date(u);
  const provisional = date !== null && now - Date.parse(`${date}T00:00:00Z`) < S2_PROVISIONAL_DAYS * DAY_MS;
  return { maxAgeMs: provisional ? S2_RECENT_MAX_AGE_MS : TILE_MAX_AGE_MS, ...h.rule };
}

/**
 * Chiave di cache. Le richieste a intervalli di byte (archivi PMTiles) non si possono salvare come
 * tali (la Cache API rifiuta le risposte 206): ogni intervallo diventa una voce a sé. L'intervallo va
 * nella query e non nel frammento `#`, che la Cache API ignora (misurato: tutti gli intervalli di un
 * archivio finivano sulla stessa voce e offline arrivavano byte sbagliati).
 */
export function cacheKey(url: string, range: string | null): string {
  if (!range) return url;
  const u = new URL(url);
  u.hash = '';
  u.searchParams.set('ae3d-range', range.replace(/\s+/g, ''));
  return u.href;
}

export function isFresh(storedAt: number, maxAgeMs: number, now = Date.now()): boolean {
  return Number.isFinite(storedAt) && now - storedAt < maxAgeMs;
}
