/**
 * Strava: autorizzazione OAuth tramite il Worker (client_secret) e lettura delle attività direttamente da
 * www.strava.com/api/v3 con il token dell'utente. Verificato il 2026-12-08 (SOURCES.md):
 * - authorize: https://www.strava.com/oauth/authorize, response_type=code, redirect_uri nel "callback domain"
 *   dell'app Strava (localhost e 127.0.0.1 sempre ammessi);
 * - token di accesso validi 6 ore; il rinnovo può restituire un nuovo refresh token e invalida il precedente;
 * - limiti predefiniti: 100 letture ogni 15 minuti e 1.000 al giorno per applicazione; 429 se superati;
 * - /athlete/activities: per_page fino a 200; l'API risponde con CORS `*` ma non espone le intestazioni
 *   X-RateLimit-*, quindi il browser non può leggerne l'uso: si limita il numero di pagine e ci si ferma al 429.
 */
import { fromApi, type StravaActivity } from './activities';
import { clearAll, loadAuth, saveAuth, type KeyValueStore, type StravaAuth } from './store';

export const STRAVA_API = 'https://www.strava.com/api/v3';
export const STRAVA_AUTHORIZE = 'https://www.strava.com/oauth/authorize';
/**
 * Lettura di tutte le proprie attività (anche "Solo io" e dentro le zone private: le vede solo chi le possiede) e
 * scrittura, per caricare le uscite registrate con l'app. Si può togliere la spunta alla scrittura.
 */
export const STRAVA_SCOPE = 'activity:read_all,activity:write';
export const canUploadScope = (scope: string): boolean => scope.split(/[\s,]+/).includes('activity:write');
/** Ogni quanto e quante volte si chiede l'esito di un caricamento (Strava: al più una volta al secondo). */
const UPLOAD_POLL_MS = 1500;
const UPLOAD_POLLS = 20;
export const PER_PAGE = 200;
/** Al più 20 pagine per scaricamento (4.000 attività): un quinto delle letture di 15 minuti dell'applicazione. */
export const MAX_PAGES = 20;
/** Margine prima della scadenza del token di accesso. */
const EXPIRY_MARGIN_S = 300;
const STATE_KEY = 'ae3d-strava-state';

export type StravaConfig = { configured: true; clientId: string } | { configured: false; reason: string };

export interface ClientDeps {
  workerUrl?: string;
  store: KeyValueStore;
  fetch?: typeof fetch;
  now?: () => number;
}

export class StravaError extends Error {
  constructor(
    message: string,
    readonly kind: 'auth' | 'rate' | 'network' | 'config',
  ) {
    super(message);
  }
}

/** URL della pagina di autorizzazione di Strava. */
export function authorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', approval_prompt: 'auto', scope: STRAVA_SCOPE, state });
  return `${STRAVA_AUTHORIZE}?${q}`;
}

export type OAuthReturn = { code: string; scope: string } | { error: string } | null;

/** Ritorno da Strava (?code=…&scope=…&state=… oppure ?error=access_denied); null se l'indirizzo non lo è. */
export function parseOAuthReturn(search: string, expectedState: string | null): OAuthReturn {
  const q = new URLSearchParams(search);
  const state = q.get('state');
  if (!state || (!q.has('code') && !q.has('error'))) return null;
  if (!expectedState || state !== expectedState) return { error: 'risposta di Strava non richiesta da questa pagina' };
  const err = q.get('error');
  if (err) return { error: err === 'access_denied' ? 'autorizzazione negata' : err };
  return { code: q.get('code')!, scope: q.get('scope') ?? '' };
}

/** Indirizzo pulito dopo il ritorno da Strava: senza i parametri OAuth, con la vista (hash) salvata prima di partire. */
export function cleanReturnUrl(href: string, hash: string): string {
  const u = new URL(href);
  for (const k of ['code', 'scope', 'state', 'error']) u.searchParams.delete(k);
  u.hash = hash;
  return u.href;
}

export class StravaClient {
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly deps: ClientDeps) {
    this.fetchFn = deps.fetch ?? ((...a) => fetch(...a));
    this.now = deps.now ?? Date.now;
  }

  get auth(): StravaAuth | null {
    return loadAuth(this.deps.store);
  }

  /** Il Worker ha i secret Strava? Senza Worker, o con un Worker che non conosce /strava/, no. */
  async config(): Promise<StravaConfig> {
    if (!this.deps.workerUrl) return { configured: false, reason: 'Worker non configurato in questa installazione' };
    try {
      const res = await this.fetchFn(`${this.deps.workerUrl}/strava/config`);
      if (!res.ok) return { configured: false, reason: `il Worker non gestisce Strava (${res.status})` };
      const j = (await res.json()) as { configured?: boolean; clientId?: string };
      return j.configured && j.clientId ? { configured: true, clientId: String(j.clientId) } : { configured: false, reason: 'credenziali Strava non impostate nel Worker' };
    } catch {
      return { configured: false, reason: 'Worker non raggiungibile' };
    }
  }

  /** Prepara lo stato anti-CSRF (sessionStorage) e restituisce l'URL di autorizzazione. */
  beginLogin(clientId: string, redirectUri: string, session: KeyValueStore, hash: string, mark = ''): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + mark;
    session.setItem(STATE_KEY, JSON.stringify({ state, hash }));
    return authorizeUrl(clientId, redirectUri, state);
  }

  /** Stato e vista salvati da beginLogin (letti una volta sola). */
  static takeLoginState(session: KeyValueStore): { state: string; hash: string } | null {
    try {
      const v = session.getItem(STATE_KEY);
      session.removeItem(STATE_KEY);
      return v ? (JSON.parse(v) as { state: string; hash: string }) : null;
    } catch {
      return null;
    }
  }

  private async worker(path: string, body: Record<string, string>): Promise<Response> {
    if (!this.deps.workerUrl) throw new StravaError('Worker non configurato', 'config');
    try {
      return await this.fetchFn(`${this.deps.workerUrl}/strava/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch {
      throw new StravaError('Worker non raggiungibile', 'network');
    }
  }

  private async tokenFrom(res: Response, scope: string, previous?: StravaAuth): Promise<StravaAuth> {
    if (res.status === 503) throw new StravaError('Strava non configurato nel Worker', 'config');
    if (res.status === 429) throw new StravaError('troppe richieste a Strava, riprova tra 15 minuti', 'rate');
    if (!res.ok) throw new StravaError(`autorizzazione non valida (${res.status}): ricollega Strava`, 'auth');
    const j = (await res.json()) as { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number; firstname?: string } };
    const a: StravaAuth = {
      accessToken: j.access_token,
      refreshToken: j.refresh_token,
      expiresAt: j.expires_at,
      scope,
      athleteId: j.athlete?.id ?? previous?.athleteId,
      firstname: j.athlete?.firstname ?? previous?.firstname,
    };
    saveAuth(this.deps.store, a);
    return a;
  }

  /** Scambia il codice del ritorno da Strava con i token (tramite il Worker) e li salva nel browser. */
  async exchange(code: string, scope: string): Promise<StravaAuth> {
    return this.tokenFrom(await this.worker('token', { code }), scope);
  }

  /** Token di accesso valido, rinnovato tramite il Worker se scade entro 5 minuti (o se `force`). */
  async accessToken(force = false): Promise<string> {
    const a = this.auth;
    if (!a) throw new StravaError('Strava non collegato', 'auth');
    if (!force && a.expiresAt - EXPIRY_MARGIN_S > this.now() / 1000) return a.accessToken;
    const res = await this.worker('refresh', { refresh_token: a.refreshToken });
    return (await this.tokenFrom(res, a.scope, a)).accessToken;
  }

  /**
   * Carica un GPX come nuova attività. Strava lo elabora dopo: si aspetta l'esito. Rende 'caricata', 'doppione' se là
   * c'è già, o 'in elaborazione' se tarda.
   */
  async upload(gpx: Blob, name: string, externalId: string, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<'caricata' | 'doppione' | 'in elaborazione'> {
    const form = new FormData();
    form.set('file', gpx, `${externalId}.gpx`);
    form.set('data_type', 'gpx');
    form.set('name', name);
    form.set('external_id', externalId);
    let res = await this.api('/uploads', undefined, { method: 'POST', body: form });
    for (let i = 0; ; i++) {
      if (res.status === 429) throw new StravaError('troppe richieste a Strava, riprova tra 15 minuti', 'rate');
      if (res.status === 401 || res.status === 403) throw new StravaError('manca il permesso di caricare: scollega e ricollega Strava', 'auth');
      const j = (await res.json()) as { id_str?: string; id?: number; error?: string | null; activity_id?: number | null };
      if (j.error) {
        if (/duplicate/i.test(j.error)) return 'doppione';
        throw new StravaError(j.error.replace(/<[^>]*>/g, ''), 'network');
      }
      if (!res.ok) throw new StravaError(`Strava ha risposto ${res.status}`, 'network');
      if (j.activity_id) return 'caricata';
      if (i >= UPLOAD_POLLS) return 'in elaborazione';
      await sleep(UPLOAD_POLL_MS);
      res = await this.api(`/uploads/${j.id_str ?? j.id}`);
    }
  }

  private async api(path: string, signal?: AbortSignal, init: RequestInit = {}): Promise<Response> {
    const call = async (token: string) => {
      try {
        return await this.fetchFn(`${STRAVA_API}${path}`, { ...init, headers: { Authorization: `Bearer ${token}` }, signal });
      } catch (e) {
        if (signal?.aborted) throw e;
        throw new StravaError('Strava non raggiungibile', 'network');
      }
    };
    let res = await call(await this.accessToken());
    // Token revocato o scaduto prima del previsto: un solo rinnovo.
    if (res.status === 401) res = await call(await this.accessToken(true));
    return res;
  }

  /**
   * Tutte le attività con percorso, pagina per pagina (200 per pagina, al più MAX_PAGES). Al 429 si ferma e
   * restituisce quelle lette, segnate come incomplete.
   */
  async fetchActivities(onProgress?: (read: number) => void, signal?: AbortSignal): Promise<{ activities: StravaActivity[]; partial: boolean; skipped: number }> {
    const out: StravaActivity[] = [];
    let read = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await this.api(`/athlete/activities?per_page=${PER_PAGE}&page=${page}`, signal);
      if (res.status === 429) {
        if (!out.length) throw new StravaError('limite di richieste di Strava raggiunto: riprova tra 15 minuti', 'rate');
        return { activities: out, partial: true, skipped: read - out.length };
      }
      if (res.status === 401 || res.status === 403) throw new StravaError('Strava ha rifiutato l’accesso alle attività: ricollega Strava', 'auth');
      if (!res.ok) throw new StravaError(`Strava ha risposto ${res.status}`, 'network');
      const list = (await res.json()) as unknown[];
      if (!Array.isArray(list)) throw new StravaError('risposta di Strava inattesa', 'network');
      read += list.length;
      for (const raw of list) {
        const a = fromApi(raw);
        if (a) out.push(a);
      }
      onProgress?.(read);
      if (list.length < PER_PAGE) return { activities: out, partial: false, skipped: read - out.length };
    }
    return { activities: out, partial: true, skipped: read - out.length };
  }

  /**
   * "Scollega": revoca l'autorizzazione su Strava (tramite il Worker) e cancella token e copia dal browser,
   * anche se la revoca non riesce. Restituisce true se Strava l'ha confermata.
   */
  async disconnect(): Promise<boolean> {
    const a = this.auth;
    clearAll(this.deps.store);
    if (!a) return true;
    try {
      const res = await this.worker('revoke', { token: a.refreshToken });
      return res.ok;
    } catch {
      return false;
    }
  }
}
