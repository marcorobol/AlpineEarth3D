/**
 * Token e copia delle attività Strava, solo nel browser (localStorage): nessun server del sito li conserva.
 *
 * Regole della Strava API Policy (in vigore dal 2026-06-01, verificata il 2026-12-08, SOURCES.md):
 * - §6.2: dati Strava in cache al più 7 giorni → la copia più vecchia si cancella, anche senza rete;
 * - §6.3: le attività cancellate su Strava devono sparire entro 48 ore → dopo 48 ore la copia si riscarica;
 * - §7.4: alla revoca dell'autorizzazione i dati vanno cancellati → "Scollega" toglie token e copia.
 */
import type { StravaActivity } from './activities';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const AUTH_KEY = 'ae3d-strava-auth-v1';
export const CACHE_KEY = 'ae3d-strava-activities-v1';
const HOUR_MS = 3_600_000;
/** Oltre questa età la copia si aggiorna appena possibile (cancellazioni su Strava entro 48 ore). */
export const CACHE_REFRESH_MS = 48 * HOUR_MS;
/** Età massima ammessa dalla policy Strava: oltre, la copia si cancella. */
export const CACHE_MAX_AGE_MS = 7 * 24 * HOUR_MS;
/**
 * Spazio massimo per la copia (caratteri JSON). localStorage concede circa 5 milioni di caratteri per sito;
 * una polilinea riassuntiva pesa 0,5–3 kB, quindi stanno circa 1.500–5.000 attività. Oltre, si tengono le più recenti.
 */
export const MAX_CACHE_CHARS = 3_500_000;

export interface StravaAuth {
  accessToken: string;
  refreshToken: string;
  /** Scadenza del token di accesso, secondi Unix (come `expires_at` di Strava). */
  expiresAt: number;
  /** Ambiti concessi dall'utente nella pagina di Strava (può togliere quelli chiesti). */
  scope: string;
  athleteId?: number;
  firstname?: string;
}

export interface ActivityCache {
  athleteId?: number;
  savedAt: number;
  /** Più recenti prima. */
  activities: StravaActivity[];
  /** Attività non salvate perché oltre lo spazio disponibile. */
  dropped: number;
  /** Scaricamento interrotto (limite di richieste di Strava): elenco incompleto. */
  partial?: boolean;
}

function readJson<T>(s: KeyValueStore, key: string): T | null {
  try {
    const v = s.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function loadAuth(s: KeyValueStore): StravaAuth | null {
  const a = readJson<StravaAuth>(s, AUTH_KEY);
  return a && typeof a.accessToken === 'string' && typeof a.refreshToken === 'string' && typeof a.expiresAt === 'number' ? a : null;
}

export function saveAuth(s: KeyValueStore, a: StravaAuth): void {
  s.setItem(AUTH_KEY, JSON.stringify(a));
}

/** L'utente ha concesso la lettura delle attività? (activity:read o activity:read_all) */
export function canReadActivities(scope: string): boolean {
  return scope.split(/[\s,]+/).some((x) => x === 'activity:read' || x === 'activity:read_all');
}

/** Copia salvata, se esiste e non è oltre i 7 giorni (in quel caso viene cancellata). */
export function loadCache(s: KeyValueStore, now = Date.now()): ActivityCache | null {
  const c = readJson<ActivityCache>(s, CACHE_KEY);
  if (!c || !Array.isArray(c.activities) || typeof c.savedAt !== 'number') return null;
  if (!(now - c.savedAt < CACHE_MAX_AGE_MS) || c.savedAt > now + HOUR_MS) {
    s.removeItem(CACHE_KEY);
    return null;
  }
  return c;
}

export function cacheIsStale(c: ActivityCache, now = Date.now()): boolean {
  return Boolean(c.partial) || now - c.savedAt >= CACHE_REFRESH_MS;
}

/**
 * Salva la copia (più recenti prima) entro MAX_CACHE_CHARS; restituisce quello che è stato davvero salvato.
 * Se il browser rifiuta lo spazio, dimezza finché ci sta.
 */
export function saveCache(s: KeyValueStore, list: StravaActivity[], meta: { athleteId?: number; partial?: boolean }, now = Date.now(), maxChars = MAX_CACHE_CHARS): ActivityCache {
  const sorted = [...list].sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : b.id - a.id));
  let keep = sorted.length;
  let size = 2;
  for (let i = 0; i < sorted.length; i++) {
    size += JSON.stringify(sorted[i]).length + 1;
    if (size > maxChars) {
      keep = i;
      break;
    }
  }
  for (;;) {
    const c: ActivityCache = { athleteId: meta.athleteId, savedAt: now, activities: sorted.slice(0, keep), dropped: sorted.length - keep, ...(meta.partial ? { partial: true } : {}) };
    try {
      s.setItem(CACHE_KEY, JSON.stringify(c));
      return c;
    } catch {
      if (keep === 0) return c; // nemmeno vuota: resta solo in memoria
      keep = Math.floor(keep / 2);
    }
  }
}

/** "Scollega": via token e copia delle attività. */
export function clearAll(s: KeyValueStore): void {
  s.removeItem(AUTH_KEY);
  s.removeItem(CACHE_KEY);
}
