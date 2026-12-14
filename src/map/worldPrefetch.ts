import { expandTemplate } from '../offline/tiles';

/**
 * Precarico del mondo: le tessere dei livelli bassi dello sfondo satellitare (z0–z4, 341 tessere) si scaricano una volta
 * in idle e restano nella cache del browser e del service worker. Insieme allo strato fisso `base-lowres`
 * (src/map/style.ts) evitano che zoomando indietro la mappa resti vuota in attesa delle tessere nuove.
 */
export const WORLD_PREFETCH_MAXZOOM = 4;
export const WORLD_PREFETCH_KEY = 'ae3d-world-prefetch-v1';

/** Tutte le tessere da z0 a `maxzoom` per il modello con {z}/{x}/{y}. */
export function worldTileUrls(template: string, maxzoom = WORLD_PREFETCH_MAXZOOM): string[] {
  const urls: string[] = [];
  for (let z = 0; z <= maxzoom; z++) {
    const n = 2 ** z;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) urls.push(expandTemplate(template, z, x, y));
  }
  return urls;
}

interface Env {
  fetch: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** Connessione a risparmio dati o lenta: non si scarica nulla. */
  saveData: boolean;
  idle: (fn: () => void) => void;
}

const browserEnv = (): Env => {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return {
    fetch: globalThis.fetch.bind(globalThis),
    storage: localStorage,
    saveData: Boolean(conn?.saveData) || /(^|-)2g$/.test(conn?.effectiveType ?? ''),
    idle: (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 1500)),
  };
};

/**
 * Scarica le tessere mancanti, due alla volta, ognuna in un momento di quiete. Non rifà nulla se già completato.
 * Restituisce il numero di tessere richieste (0 se già fatto o se la connessione è a risparmio dati).
 */
export async function prefetchWorld(template: string, env: Env = browserEnv()): Promise<number> {
  if (env.saveData || env.storage.getItem(WORLD_PREFETCH_KEY)) return 0;
  const urls = worldTileUrls(template);
  let next = 0;
  let failed = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= urls.length) return;
      await new Promise<void>((resolve) => env.idle(resolve));
      try {
        const r = await env.fetch(urls[i]);
        if (!r.ok) failed++;
        else await r.arrayBuffer();
      } catch {
        failed++;
      }
    }
  };
  await Promise.all([worker(), worker()]);
  // Segnato solo se è andato quasi tutto bene: altrimenti si riprova al prossimo avvio.
  if (failed <= urls.length * 0.02) env.storage.setItem(WORLD_PREFETCH_KEY, new Date().toISOString());
  return urls.length;
}
