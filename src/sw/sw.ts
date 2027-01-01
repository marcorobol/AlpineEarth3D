/**
 * Service worker dell'uso offline (fase A). Compilato a parte in `sw.js` (scripts/vite/serviceWorker.ts).
 *
 * - Pagina e codice: salvati all'installazione dall'elenco `precache.json` della build. Le pagine
 *   si chiedono prima alla rete (4 s), poi alla cache: online si vede sempre l'ultima versione.
 * - Tessere (immagini, terreno, nomi): prima la cache, se fresca; altrimenti la rete, e senza rete
 *   la copia vecchia. Le richieste con `cache: 'reload'` vanno sempre in rete (archivi sostituiti). Si salvano anche i 404 ("qui non c'è nulla"), così offline non sembrano guasti.
 * - Nessun dato lascia il browser: è solo una copia locale di ciò che la mappa ha già scaricato.
 *
 * Niente import/export a livello di modulo oltre a policy.ts: sw.js deve restare uno script singolo.
 */
import { cacheKey, isFresh, SHELL_CACHE_PREFIX, TILE_CACHE, TILE_MAX_ENTRIES, tileRule, wantsFresh, type TileRule } from './policy';

interface ExtendableEventLike extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  respondWith(r: Promise<Response> | Response): void;
}
interface SwScope {
  location: Location;
  registration: { scope: string };
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', fn: (e: ExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', fn: (e: FetchEventLike) => void): void;
  addEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
}

const sw = self as unknown as SwScope;
const BASE = new URL(sw.registration.scope).pathname; // es. /AlpineEarth3D/
/** Nell'app Android (`sw.js?app`): pagina e codice stanno nel pacchetto, qui si salvano solo le tessere. */
const APP = new URL(sw.location.href).searchParams.has('app');
const STORED_AT = 'x-ae3d-stored-at';
const ORIG_STATUS = 'x-ae3d-status';

/**
 * La pagina chiede i suoi file con l'intestazione Origin (script e CSS `crossorigin`), quelli salvati
 * all'installazione no: con `Vary: Origin` del server non combacerebbero mai (misurato con vite preview).
 */
const SHELL_MATCH: CacheQueryOptions = { ignoreSearch: true, ignoreVary: true };

let shellCache = ''; // nome con la versione, noto dopo l'installazione o dalla cache esistente

async function currentShell(): Promise<string> {
  if (shellCache) return shellCache;
  const names = (await caches.keys()).filter((n) => n.startsWith(SHELL_CACHE_PREFIX));
  shellCache = names.sort().at(-1) ?? '';
  return shellCache;
}

sw.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      if (APP) return sw.skipWaiting();
      const res = await fetch(`${BASE}precache.json`, { cache: 'no-store' });
      const { version, files } = (await res.json()) as { version: string; files: string[] };
      shellCache = `${SHELL_CACHE_PREFIX}${version}`;
      const cache = await caches.open(shellCache);
      // Le pagine senza passare dalla cache HTTP (10 minuti su GitHub Pages), o si salverebbe quella vecchia.
      await cache.addAll(files.map((f) => (f === '' || f.endsWith('.html') ? new Request(`${BASE}${f}`, { cache: 'reload' }) : `${BASE}${f}`)));
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keep = await currentShell();
      for (const n of await caches.keys()) if (n.startsWith(SHELL_CACHE_PREFIX) && n !== keep) await caches.delete(n);
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (APP && url.origin === sw.location.origin) return;
  if (req.mode === 'navigate' && url.origin === sw.location.origin) {
    e.respondWith(page(req));
    return;
  }
  if (url.origin === sw.location.origin && url.pathname.startsWith(BASE) && !url.pathname.startsWith(`${BASE}proxy/`)) {
    e.respondWith(shellAsset(req));
    return;
  }
  const rule = tileRule(url);
  if (rule) e.respondWith(tile(req, rule));
});

async function page(req: Request): Promise<Response> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 4000));
  const net = fetch(req).catch(() => null);
  const res = await Promise.race([net, timeout]);
  if (res?.ok) return res;
  const cache = await caches.open(await currentShell());
  const path = new URL(req.url).pathname;
  const hit = (await cache.match(req, SHELL_MATCH)) ?? (path.endsWith('/') ? await cache.match(`${BASE}index.html`, SHELL_MATCH) : undefined);
  if (hit) return hit;
  return (await net) ?? Response.error();
}

async function shellAsset(req: Request): Promise<Response> {
  const name = await currentShell();
  const hit = name ? await (await caches.open(name)).match(req, SHELL_MATCH) : undefined;
  return hit ?? fetch(req);
}

let puts = 0;

async function store(cache: Cache, key: string, res: Response): Promise<void> {
  const headers = new Headers(res.headers);
  headers.set(STORED_AT, String(Date.now()));
  if (res.status === 206) headers.set(ORIG_STATUS, '206');
  // La Cache API rifiuta i 206: si salva come 200 e si ricostruisce alla lettura.
  const status = res.status === 206 ? 200 : res.status;
  await cache.put(key, new Response(await res.blob(), { status, statusText: res.statusText, headers }));
  if (++puts % 300 === 0) void trim(cache);
}

/** Toglie le voci più vecchie (ordine di inserimento) oltre il tetto. */
async function trim(cache: Cache): Promise<void> {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - TILE_MAX_ENTRIES))) await cache.delete(k);
}

function restore(hit: Response): Response {
  if (hit.headers.get(ORIG_STATUS) !== '206') return hit;
  return new Response(hit.body, { status: 206, statusText: 'Partial Content', headers: hit.headers });
}

async function tile(req: Request, rule: TileRule): Promise<Response> {
  const cache = await caches.open(TILE_CACHE);
  const key = cacheKey(req.url, req.headers.get('range'));
  const hit = await cache.match(key);
  // Con `cache: 'reload'` si va in rete anche con una copia fresca (che resta il ripiego senza rete).
  if (hit && !wantsFresh(req.cache) && isFresh(Number(hit.headers.get(STORED_AT)), rule.maxAgeMs)) return restore(hit);
  try {
    const res = await fetch(req);
    // Solo risposte leggibili (CORS): le opache non si possono controllare né riusare con WebGL.
    if ((res.ok || res.status === 404) && res.type !== 'opaque') await store(cache, key, res.clone());
    return res;
  } catch (err) {
    if (hit) return restore(hit); // senza rete: la copia vecchia va bene
    if (rule.noCors404 && navigator.onLine) {
      const nf = new Response(null, { status: 404, statusText: 'Not Found' });
      await store(cache, key, nf.clone());
      return nf;
    }
    throw err;
  }
}

sw.addEventListener('message', (e) => {
  if (e.data === 'clear-tiles') void caches.delete(TILE_CACHE);
});
