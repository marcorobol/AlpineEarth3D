/**
 * Intervals.icu dal solo browser: OAuth da "client pubblico" con PKCE (S256), quindi senza client_secret né Worker.
 * Verificato il 2026-12-31 (SOURCES.md): il client_id è pubblico (compare nell'indirizzo di autorizzazione); token e
 * API rispondono con CORS alle nostre origini; nessun rinnovo documentato; 10 richieste al secondo per indirizzo IP,
 * 2.500 ogni 15 minuti e 8.000 al giorno per tutta l'app.
 */
import type { KeyValueStore } from '../strava/store';
import { fromList, LIST_FIELDS, trackFromMap, type ListedActivity } from './activities';

export const INTERVALS_CLIENT_ID = '3100';
export const INTERVALS_AUTHORIZE = 'https://intervals.icu/oauth/authorize';
export const INTERVALS_TOKEN = 'https://intervals.icu/api/oauth/token';
export const INTERVALS_API = 'https://intervals.icu/api/v1';
export const AUTH_KEY = 'ae3d-intervals-auth-v1';
const LOGIN_KEY = 'ae3d-intervals-login';
/** Distingue il ritorno da Intervals.icu da quello di Strava (stessi parametri nell'indirizzo). */
const STATE_PREFIX = 'icu-';
/** Distanza minima fra le richieste: circa 7 al secondo, sotto il limite di 10. */
export const MIN_GAP_MS = 140;

export interface IntervalsAuth {
  accessToken: string;
  scope: string;
  athleteId?: string;
  name?: string;
}

export class IntervalsError extends Error {
  constructor(
    message: string,
    readonly kind: 'auth' | 'rate' | 'network' | 'file',
  ) {
    super(message);
  }
}

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** Chi carica chiede la scrittura, che comprende la lettura. */
export const scopeFor = (upload: boolean): string => (upload ? 'ACTIVITY:WRITE' : 'ACTIVITY:READ');
export const canUpload = (scope: string): boolean => scope.split(/[\s,]+/).includes('ACTIVITY:WRITE');
export const canRead = (scope: string): boolean => canUpload(scope) || scope.split(/[\s,]+/).includes('ACTIVITY:READ');

/** L'indirizzo è un ritorno da Intervals.icu? */
export function isIntervalsReturn(search: string): boolean {
  const q = new URLSearchParams(search);
  return Boolean(q.get('state')?.startsWith(STATE_PREFIX)) && (q.has('code') || q.has('error'));
}

/** Indirizzo di ritorno registrato: la cartella del sito, anche se la pagina è aperta come index.html. */
export const redirectUri = (loc: { origin: string; pathname: string }): string => `${loc.origin}${loc.pathname.replace(/index\.html$/, '')}`;

interface LoginState {
  state: string;
  verifier: string;
  redirect: string;
  hash: string;
}

export interface IntervalsDeps {
  store: KeyValueStore;
  session: KeyValueStore;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export class IntervalsClient {
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private nextSlot = 0;

  constructor(private readonly deps: IntervalsDeps) {
    this.fetchFn = deps.fetch ?? ((...a) => fetch(...a));
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = deps.now ?? Date.now;
  }

  get auth(): IntervalsAuth | null {
    try {
      const a = JSON.parse(this.deps.store.getItem(AUTH_KEY) ?? 'null') as IntervalsAuth | null;
      return a && typeof a.accessToken === 'string' && typeof a.scope === 'string' ? a : null;
    } catch {
      return null;
    }
  }

  forget(): void {
    this.deps.store.removeItem(AUTH_KEY);
  }

  /** Prepara stato e verifica PKCE (sessionStorage) e restituisce la pagina di autorizzazione. */
  async beginLogin(redirect: string, hash: string, upload: boolean, mark = ''): Promise<string> {
    const state = STATE_PREFIX + base64url(crypto.getRandomValues(new Uint8Array(16))) + mark;
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    const login: LoginState = { state, verifier, redirect, hash };
    this.deps.session.setItem(LOGIN_KEY, JSON.stringify(login));
    const q = new URLSearchParams({ client_id: INTERVALS_CLIENT_ID, redirect_uri: redirect, scope: scopeFor(upload), state, code_challenge: await pkceChallenge(verifier), code_challenge_method: 'S256' });
    return `${INTERVALS_AUTHORIZE}?${q}`;
  }

  /** Vista di partenza e scambio del codice, dal ritorno in `search`. Lo stato salvato si legge una volta sola. */
  finishLogin(search: string): { hash: string; auth: Promise<IntervalsAuth> } {
    let saved: LoginState | null = null;
    try {
      saved = JSON.parse(this.deps.session.getItem(LOGIN_KEY) ?? 'null') as LoginState | null;
    } catch {
      // stato illeggibile: come se non ci fosse
    }
    this.deps.session.removeItem(LOGIN_KEY);
    return { hash: saved?.hash ?? '', auth: this.exchange(new URLSearchParams(search), saved) };
  }

  private async exchange(q: URLSearchParams, saved: LoginState | null): Promise<IntervalsAuth> {
    if (!saved || q.get('state') !== saved.state) throw new IntervalsError('risposta non richiesta da questa pagina', 'auth');
    const err = q.get('error');
    if (err) throw new IntervalsError(err === 'access_denied' ? 'autorizzazione negata' : err, 'auth');
    let res: Response;
    try {
      res = await this.fetchFn(INTERVALS_TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: INTERVALS_CLIENT_ID, code: q.get('code') ?? '', code_verifier: saved.verifier, redirect_uri: saved.redirect }) });
    } catch {
      throw new IntervalsError('Intervals.icu non raggiungibile', 'network');
    }
    if (!res.ok) throw new IntervalsError(`Intervals.icu ha rifiutato il codice (${res.status}): riprova`, 'auth');
    const j = (await res.json()) as { access_token?: unknown; scope?: unknown; athlete?: { id?: unknown; name?: unknown } };
    if (typeof j.access_token !== 'string') throw new IntervalsError('risposta di Intervals.icu inattesa', 'network');
    const auth: IntervalsAuth = {
      accessToken: j.access_token,
      scope: typeof j.scope === 'string' ? j.scope : '',
      ...(j.athlete?.id !== undefined ? { athleteId: String(j.athlete.id) } : {}),
      ...(typeof j.athlete?.name === 'string' ? { name: j.athlete.name } : {}),
    };
    if (!canRead(auth.scope)) throw new IntervalsError('manca il permesso di leggere le attività', 'auth');
    this.deps.store.setItem(AUTH_KEY, JSON.stringify(auth));
    return auth;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const auth = this.auth;
    if (!auth) throw new IntervalsError('Intervals.icu non collegato', 'auth');
    for (let attempt = 0; ; attempt++) {
      const wait = this.nextSlot - this.now();
      this.nextSlot = Math.max(this.now(), this.nextSlot) + MIN_GAP_MS;
      if (wait > 0) await this.sleep(wait);
      init.signal?.throwIfAborted();
      let res: Response;
      try {
        res = await this.fetchFn(`${INTERVALS_API}${path}`, { ...init, headers: { Authorization: `Bearer ${auth.accessToken}` } });
      } catch (e) {
        if (init.signal?.aborted) throw e;
        throw new IntervalsError('Intervals.icu non raggiungibile', 'network');
      }
      if (res.status === 401 || res.status === 403) throw new IntervalsError('Intervals.icu ha rifiutato l’accesso', 'auth');
      if (res.status !== 429) return res;
      // Il limite al secondo passa subito; quelli a 15 minuti e al giorno no: un solo nuovo tentativo.
      if (attempt) throw new IntervalsError('limite di richieste di Intervals.icu raggiunto', 'rate');
      await this.sleep(3000);
    }
  }

  /** Tutte le attività (una sola richiesta, senza percorsi). */
  async list(): Promise<ListedActivity[]> {
    const res = await this.call(`/athlete/0/activities?oldest=1970-01-01&fields=${LIST_FIELDS.join(',')}`);
    if (!res.ok) throw new IntervalsError(`Intervals.icu ha risposto ${res.status}`, 'network');
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) throw new IntervalsError('risposta di Intervals.icu inattesa', 'network');
    return raw.map(fromList).filter((a) => a !== null);
  }

  /** Percorso di un'attività; vuoto se non ne ha. */
  async track(id: string): Promise<{ polyline: string; points: number }> {
    const res = await this.call(`/activity/${encodeURIComponent(id)}/map`);
    if (res.status === 404 || res.status === 422) return { polyline: '', points: 0 };
    if (!res.ok) throw new IntervalsError(`Intervals.icu ha risposto ${res.status}`, 'network');
    return trackFromMap(await res.json());
  }

  /** Carica un file originale. `true` se ha creato un'attività, `false` se Intervals.icu aveva già lo stesso file. */
  async upload(file: Blob, fileName: string, o: { name?: string; externalId?: string }, signal?: AbortSignal): Promise<boolean> {
    const q = new URLSearchParams({ ...(o.name ? { name: o.name } : {}), ...(o.externalId ? { external_id: o.externalId } : {}) });
    const body = new FormData();
    body.append('file', file, fileName);
    const res = await this.call(`/athlete/0/activities?${q}`, { method: 'POST', body, signal });
    if (!res.ok) throw new IntervalsError(`rifiutato (${res.status})`, res.status >= 500 ? 'network' : 'file');
    return res.status === 201;
  }

  /** Revoca l'autorizzazione e dimentica il token anche se la revoca non riesce; `true` se confermata. */
  async disconnect(): Promise<boolean> {
    if (!this.auth) return true;
    try {
      return (await this.call('/disconnect-app', { method: 'DELETE' })).ok;
    } catch (e) {
      // Token già non valido: non c'è più nulla da revocare.
      return e instanceof IntervalsError && e.kind === 'auth';
    } finally {
      this.forget();
    }
  }
}
