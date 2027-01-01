import { Capacitor } from '@capacitor/core';
/**
 * Lato pagina dell'uso offline: registrazione del service worker (solo nella build) e
 * informazioni sullo spazio usato. Il nome della cache delle tessere è ripetuto qui apposta
 * (stesso valore di src/sw/policy.ts, verificato nei test): importare policy.ts creerebbe
 * un pezzo di codice condiviso e sw.js non sarebbe più un unico script.
 */
export const TILE_CACHE_NAME = 'ae3d-tiles-v1';

export type OfflineSupport = 'attivo' | 'sviluppo' | 'non-supportato';

export function offlineSupport(): OfflineSupport {
  if (!('serviceWorker' in navigator) || typeof caches === 'undefined') return 'non-supportato';
  return import.meta.env.PROD ? 'attivo' : 'sviluppo';
}

export async function registerServiceWorker(): Promise<void> {
  if (offlineSupport() !== 'attivo') return;
  const base = import.meta.env.BASE_URL;
  try {
    // Nell'app Android i file sono già nel pacchetto: il service worker salva solo le tessere (`?app`, sw.ts), così
    // dopo un aggiornamento non resta in giro il codice vecchio.
    await navigator.serviceWorker.register(`${base}sw.js${Capacitor.isNativePlatform() ? '?app' : ''}`, { scope: base });
    // App installata (schermata Home): si chiede subito di non cancellare i dati salvati.
    if (Capacitor.isNativePlatform() || matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.();
  } catch (e) {
    console.warn('[offline] service worker non registrato', e);
  }
}

export interface StorageInfo {
  usageB: number;
  quotaB: number;
  persisted: boolean;
}

export async function storageInfo(): Promise<StorageInfo | null> {
  if (!navigator.storage?.estimate) return null;
  const [est, persisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() ?? Promise.resolve(false)]);
  return { usageB: est.usage ?? 0, quotaB: est.quota ?? 0, persisted };
}

export async function requestPersist(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}

/** Svuota la cache delle tessere; restituisce quante voci conteneva. */
export async function clearTiles(): Promise<number> {
  if (!(await caches.has(TILE_CACHE_NAME))) return 0;
  const count = (await (await caches.open(TILE_CACHE_NAME)).keys()).length;
  await caches.delete(TILE_CACHE_NAME);
  return count;
}

export function fmtBytes(b: number): string {
  if (b < 1e6) return `${Math.max(0, Math.round(b / 1e3))} kB`;
  if (b < 1e9) return `${Math.round(b / 1e6)} MB`;
  return `${(b / 1e9).toLocaleString('it-IT', { maximumFractionDigits: 1 })} GB`;
}
