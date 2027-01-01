import { Capacitor } from '@capacitor/core';
import { PUBLIC_APP_URL } from '../config/appLinks';
import { APP_MARK } from '../native/oauthReturn';
import type * as maplibregl from 'maplibre-gl';
import type { StravaPanel, StravaView } from '../ui/stravaPanel';
import { TrackOverlay } from '../activities/overlay';
import { filterByCategory, type SportCategory, type StravaActivity } from './activities';
import { canUploadScope, cleanReturnUrl, parseOAuthReturn, StravaClient, StravaError, type StravaConfig } from './api';
import { STRAVA_ATTRIBUTION, STRAVA_IDS } from './layers';
import { cacheIsStale, canReadActivities, clearAll, loadCache, saveCache, type ActivityCache, type KeyValueStore } from './store';

export interface StravaControllerOptions {
  map: maplibregl.Map;
  panel: StravaPanel;
  client: StravaClient;
  store: KeyValueStore;
  session: KeyValueStore;
  show: { tracks: boolean; heat: boolean };
  /** Strato prima del quale inserire le tracce (i nomi restano sopra). */
  beforeLayer(): string | undefined;
  /** Pulsante «Condividi questa traccia» nella scheda (solo su azione dell'utente; termini in SOURCES.md). */
  onShare?(): void;
  /** La freccia della scheda: torna all'elenco di «Le mie attività». */
  onList?(current: string): void;
  /** Attività o collegamento cambiati. */
  onChange?(): void;
  /** Appena collegato (ritorno da Strava). */
  onLogin?(): void;
}

/**
 * Collega pannello, client Strava e mappa: ritorno da OAuth, copia locale delle attività (store.ts),
 * aggiornamento quando la copia ha più di 48 ore, strati e popup.
 */
export class StravaController {
  private config: StravaConfig | null = null;
  private cache: ActivityCache | null = null;
  private readonly overlay: TrackOverlay;
  private busy?: string;
  private message?: string;
  private syncing = false;
  private only: ReadonlySet<SportCategory> = new Set();

  constructor(private readonly o: StravaControllerOptions) {
    this.overlay = new TrackOverlay({ map: o.map, temporary: true, ids: STRAVA_IDS, show: o.show, attribution: STRAVA_ATTRIBUTION, beforeLayer: o.beforeLayer, onShare: o.onShare, onList: o.onList });
  }

  async init(): Promise<void> {
    this.cache = loadCache(this.o.store);
    this.setData(this.cache?.activities ?? []);
    const pending = parseOAuthReturn(location.search, null) !== null;
    this.config = await this.o.client.config();
    if (pending) await this.finishLogin();
    else this.render();
    if (this.o.client.auth && (!this.cache || cacheIsStale(this.cache)) && navigator.onLine !== false) await this.sync();
  }

  /** Ritorno da Strava: scambio del codice, indirizzo ripulito, vista ripristinata. */
  private async finishLogin(): Promise<void> {
    const saved = StravaClient.takeLoginState(this.o.session);
    const ret = parseOAuthReturn(location.search, saved?.state ?? null);
    const hash = saved?.hash ?? '';
    history.replaceState(history.state, '', cleanReturnUrl(location.href, ''));
    this.o.onLogin?.();
    // La vista di partenza: con hashchange MapLibre la applica.
    if (hash) location.hash = hash;
    if (!ret || 'error' in ret) return this.render({ kind: 'disconnected', message: `Collegamento non riuscito: ${ret && 'error' in ret ? ret.error : 'risposta non valida'}.` });
    if (!canReadActivities(ret.scope)) return this.render({ kind: 'disconnected', message: 'Strava non ha concesso la lettura delle attività: ricollega lasciando spuntata la casella delle attività.' });
    this.render({ kind: 'checking' });
    try {
      const auth = await this.o.client.exchange(ret.code, ret.scope);
      // Altro profilo: la copia precedente non è sua.
      if (this.cache && this.cache.athleteId !== undefined && this.cache.athleteId !== auth.athleteId) this.dropCache();
      this.render();
    } catch (e) {
      this.render({ kind: 'disconnected', message: `Collegamento non riuscito: ${e instanceof Error ? e.message : e}.` });
    }
  }

  /** Collegato con il permesso di scrivere. */
  get canUpload(): boolean {
    const auth = this.o.client.auth;
    return Boolean(auth && canUploadScope(auth.scope));
  }

  /** Carica un GPX e dice com'è andata. */
  async upload(gpx: Blob, name: string, externalId: string): Promise<string> {
    const outcome = await this.o.client.upload(gpx, name, externalId);
    if (outcome === 'doppione') return 'Su Strava c’è già.';
    if (outcome === 'caricata') void this.sync();
    return outcome === 'caricata' ? 'Caricata su Strava.' : 'Inviata: Strava la sta ancora elaborando.';
  }

  connect(): void {
    if (!this.config?.configured) return;
    const app = Capacitor.isNativePlatform();
    const redirect = app ? PUBLIC_APP_URL : `${location.origin}${location.pathname}`;
    location.assign(this.o.client.beginLogin(this.config.clientId, redirect, this.o.session, location.hash, app ? APP_MARK : ''));
  }

  async sync(): Promise<void> {
    const auth = this.o.client.auth;
    if (!auth || this.syncing) return;
    if (!canReadActivities(auth.scope)) {
      this.message = 'Manca il permesso di leggere le attività: scollega e ricollega Strava.';
      return this.render();
    }
    this.syncing = true;
    this.message = undefined;
    this.busy = 'Scarico l’elenco delle attività da Strava…';
    this.render();
    try {
      const r = await this.o.client.fetchActivities((n) => {
        this.busy = `Scarico l’elenco delle attività da Strava… ${n.toLocaleString('it-IT')} lette`;
        this.render();
      });
      this.cache = saveCache(this.o.store, r.activities, { athleteId: auth.athleteId, partial: r.partial });
      this.setData(this.cache.activities);
      const notes = [
        r.partial ? 'Elenco incompleto (limite di richieste di Strava o oltre 4.000 attività): riprova più tardi con Aggiorna.' : '',
        this.cache.dropped ? `Le ${this.cache.dropped.toLocaleString('it-IT')} attività più vecchie non stanno nello spazio del browser e non sono mostrate.` : '',
      ].filter(Boolean);
      this.message = notes.join(' ') || undefined;
    } catch (e) {
      if (e instanceof StravaError && e.kind === 'auth') {
        // Autorizzazione revocata o scaduta: i dati non si possono più tenere (API Policy §7.4).
        clearAll(this.o.store);
        this.cache = null;
        this.setData([]);
        this.syncing = false;
        this.busy = undefined;
        return this.render({ kind: 'disconnected', message: `${e.message}.` });
      }
      this.message = `Aggiornamento non riuscito: ${e instanceof Error ? e.message : e}.${this.cache ? ' Restano le attività già salvate.' : ''}`;
    } finally {
      this.syncing = false;
      this.busy = undefined;
    }
    this.render();
  }

  async disconnect(): Promise<void> {
    const ok = await this.o.client.disconnect();
    this.cache = null;
    this.setData([]);
    this.render({
      kind: 'disconnected',
      message: ok
        ? 'Scollegato: autorizzazione revocata e attività cancellate da questo browser.'
        : 'Attività e token cancellati da questo browser; la revoca su Strava non è stata confermata: puoi farla da strava.com/settings/apps.',
    });
  }

  /** Le attività nella copia locale (tutte, senza filtro). */
  get activities(): StravaActivity[] {
    return this.cache?.activities ?? [];
  }

  /** Filtro per sport scelto nella legenda. */
  setFilter(only: ReadonlySet<SportCategory>): void {
    this.only = new Set(only);
    const open = this.overlay.selectedId;
    if (open !== null && !filterByCategory(this.activities, this.only).some((a) => String(a.id) === open)) this.overlay.forget(open);
    this.overlay.setActivities(filterByCategory(this.activities, this.only));
  }

  /** Chiude la scheda di un'attività di Strava (fonte spenta). */
  closeCard(): void {
    if (this.overlay.selectedId !== null) this.overlay.forget(this.overlay.selectedId);
  }

  show(id: string): void {
    this.overlay.show(id);
  }

  bounds(): [number, number, number, number] | null {
    return this.overlay.bounds();
  }

  selectedTrack(): { name: string; coords: [number, number][] } | null {
    return this.overlay.selectedTrack();
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.overlay.setShow(show);
  }

  /** (Ri)aggiunge sorgente e strati: dopo ogni stile nuovo (rebuildStyle) e quando arrivano i dati. */
  applyToStyle(): void {
    this.overlay.applyToStyle();
  }

  private setData(list: StravaActivity[]): void {
    this.overlay.setActivities(filterByCategory(list, this.only));
    this.o.onChange?.();
  }

  private dropCache(): void {
    this.cache = null;
    this.setData([]);
  }

  private render(override?: StravaView): void {
    if (override) return this.o.panel.render(override);
    const auth = this.o.client.auth;
    if (!auth) {
      if (!this.config) return this.o.panel.render({ kind: 'checking' });
      return this.o.panel.render(this.config.configured ? { kind: 'disconnected', message: this.message } : { kind: 'unconfigured', reason: this.config.reason });
    }
    const list = this.cache?.activities ?? [];
    this.o.panel.render({
      kind: 'connected',
      name: auth.firstname,
      count: list.length,
      savedAt: this.cache?.savedAt,
      busy: this.busy,
      message: this.message,
    });
  }
}
