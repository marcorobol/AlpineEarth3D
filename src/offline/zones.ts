/**
 * Aree salvate per l'uso offline: elenco (nome, data, dettaglio, peso, anteprima) e, per ciascuna, le chiavi di
 * cache delle tessere richieste durante il suo download. Servono per eliminare un'area sola: si tolgono dalla
 * cache le tessere che nessun'altra area salvata usa. Solo nel browser (IndexedDB), mai inviato.
 */
import { TILE_CACHE_NAME } from './offline';
import type { LngLatBox } from './tiles';

export interface SavedZone {
  id: string;
  name: string;
  savedAt: number;
  box: LngLatBox;
  /** Dettaglio scelto, a parole (es. «Zoom 17 · circa 0,6 m per pixel»). */
  detail: string;
  tiles: number;
  bytes: number;
  /** Anteprima (JPEG in data URL) della vista al momento del download. */
  thumb: string | null;
  /** Il download è stato interrotto: l'area è parziale. */
  partial: boolean;
  /** Percorso per cui l'area è stata salvata (scheda di un itinerario o di una traccia), per rivederlo senza rete. */
  track?: SavedTrack;
}

export interface SavedTrack {
  name: string;
  /** [lng, lat] del ramo più lungo. */
  coords: [number, number][];
  /** Pagina di origine (Camptocamp, skitour.fr…), da citare quando si rivede. */
  source?: string;
}

const DB_NAME = 'ae3d-offline-zones';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('zones', { keyPath: 'id' });
      req.result.createObjectStore('keys', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, run: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const r = run(t);
      t.oncomplete = () => resolve(r ? r.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function listZones(): Promise<SavedZone[]> {
  const all = (await tx<SavedZone[]>(['zones'], 'readonly', (t) => t.objectStore('zones').getAll())) ?? [];
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

export async function saveZone(zone: SavedZone, keys: string[]): Promise<void> {
  await tx(['zones', 'keys'], 'readwrite', (t) => {
    t.objectStore('zones').put(zone);
    t.objectStore('keys').put({ id: zone.id, keys });
  });
}

/** Chiavi da togliere dalla cache eliminando un'area: le sue, meno quelle usate da altre aree salvate. */
export function keysToDelete(own: Iterable<string>, others: Iterable<Iterable<string>>): { remove: string[]; shared: number } {
  const used = new Set<string>();
  for (const list of others) for (const k of list) used.add(k);
  const remove: string[] = [];
  let shared = 0;
  for (const k of new Set(own)) {
    if (used.has(k)) shared++;
    else remove.push(k);
  }
  return { remove, shared };
}

/** Elimina un'area salvata e le sue tessere non condivise; restituisce quante ne ha tolte e quante restano per altre aree. */
export async function deleteZone(id: string): Promise<{ removed: number; shared: number }> {
  const rows = (await tx<{ id: string; keys: string[] }[]>(['keys'], 'readonly', (t) => t.objectStore('keys').getAll())) ?? [];
  const own = rows.find((r) => r.id === id)?.keys ?? [];
  const { remove, shared } = keysToDelete(
    own,
    rows.filter((r) => r.id !== id).map((r) => r.keys),
  );
  const cache = await caches.open(TILE_CACHE_NAME);
  let removed = 0;
  for (let i = 0; i < remove.length; i += 200) removed += (await Promise.all(remove.slice(i, i + 200).map((k) => cache.delete(k)))).filter(Boolean).length;
  await tx(['zones', 'keys'], 'readwrite', (t) => {
    t.objectStore('zones').delete(id);
    t.objectStore('keys').delete(id);
  });
  return { removed, shared };
}

/** Dimentica tutte le aree (dopo «Svuota le tessere salvate»). */
export async function clearZones(): Promise<void> {
  await tx(['zones', 'keys'], 'readwrite', (t) => {
    t.objectStore('zones').clear();
    t.objectStore('keys').clear();
  });
}

/**
 * Chiave di cache di una voce (come `cacheKey` di src/sw/policy.ts: niente import, sw.js deve restare un unico script;
 * il test di coerenza è in offlineZones.test.ts).
 */
export function swCacheKey(url: string, range: string | null): string {
  if (!range) return url;
  const u = new URL(url);
  u.hash = '';
  u.searchParams.set('ae3d-range', range.replace(/\s+/g, ''));
  return u.href;
}

/**
 * Chiave di cache di una richiesta GET esterna (o del proxy locale). È un insieme più largo di quanto il service worker
 * salva (non ne conosce l'elenco dei server): per le chiavi mai salvate la cancellazione non fa nulla.
 */
export function cacheKeyOf(input: RequestInfo | URL, init?: RequestInit): string | null {
  try {
    const req = input instanceof Request ? input : null;
    const url = req ? req.url : new URL(String(input), globalThis.location?.href).href;
    if ((req?.method ?? init?.method ?? 'GET').toUpperCase() !== 'GET') return null;
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || (u.origin === globalThis.location?.origin && !u.pathname.includes('/proxy/'))) return null;
    const range = new Headers(init?.headers ?? req?.headers).get('range');
    return swCacheKey(url, range);
  } catch {
    return null;
  }
}

/**
 * Registra le richieste salvabili fatte da ora a `stop()` (le tessere del download, anche quelle calcolate nel
 * browser come il terreno HD). Include quelle che la mappa fa intanto navigando: sono tessere viste, e se servono
 * ad altre aree restano comunque.
 */
export function recordCacheKeys(): { stop(): string[] } {
  const keys = new Set<string>();
  let active = true;
  const original = globalThis.fetch;
  const wrapped: typeof fetch = (input, init) => {
    if (active) {
      const k = cacheKeyOf(input, init);
      if (k) keys.add(k);
    }
    return original(input, init);
  };
  globalThis.fetch = wrapped;
  return {
    stop() {
      active = false;
      // Se nel frattempo qualcuno ha avvolto di nuovo fetch, la catena resta: il nostro anello passa e basta.
      if (globalThis.fetch === wrapped) globalThis.fetch = original;
      return [...keys];
    },
  };
}
