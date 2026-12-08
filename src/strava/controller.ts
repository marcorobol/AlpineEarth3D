import * as maplibregl from 'maplibre-gl';
import { h } from '../ui/dom';
import type { StravaPanel, StravaView } from '../ui/stravaPanel';
import { categoryCounts, CATEGORIES, fmtActivity, sportCategory, toFeatureCollection, tracksBounds, type StravaActivity, type TrackProps } from './activities';
import { cleanReturnUrl, parseOAuthReturn, StravaClient, StravaError, type StravaConfig } from './api';
import { STRAVA_HEAT_LAYER_IDS, STRAVA_HIT_LAYER_ID, STRAVA_LAYER_IDS, STRAVA_SOURCE_ID, STRAVA_TRACK_LAYER_IDS, stravaLayers, stravaSource } from './layers';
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
}

/**
 * Collega pannello, client Strava e mappa: ritorno da OAuth, copia locale delle attività (store.ts),
 * aggiornamento quando la copia ha più di 48 ore, strati e popup.
 */
export class StravaController {
  private config: StravaConfig | null = null;
  private cache: ActivityCache | null = null;
  private data: GeoJSON.FeatureCollection<GeoJSON.LineString, TrackProps> = { type: 'FeatureCollection', features: [] };
  private busy?: string;
  private message?: string;
  private syncing = false;
  private readonly map: maplibregl.Map;

  constructor(private readonly o: StravaControllerOptions) {
    this.map = o.map;
    this.map.on('click', STRAVA_HIT_LAYER_ID, (e) => this.popup(e));
    this.map.on('mouseenter', STRAVA_HIT_LAYER_ID, () => (this.map.getCanvas().style.cursor = 'pointer'));
    this.map.on('mouseleave', STRAVA_HIT_LAYER_ID, () => (this.map.getCanvas().style.cursor = ''));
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

  connect(): void {
    if (!this.config?.configured) return;
    const redirect = `${location.origin}${location.pathname}`;
    location.assign(this.o.client.beginLogin(this.config.clientId, redirect, this.o.session, location.hash));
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
    this.map.getCanvas().style.cursor = '';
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

  fit(): void {
    const b = tracksBounds(this.data);
    if (b) this.map.fitBounds(b, { padding: 60, pitch: Math.min(this.map.getPitch(), 50), duration: 1500 });
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.o.show = show;
    if (!this.map.getLayer(STRAVA_HIT_LAYER_ID)) return this.applyToStyle();
    const vis = (on: boolean) => (on ? 'visible' : 'none');
    for (const id of STRAVA_TRACK_LAYER_IDS) this.map.setLayoutProperty(id, 'visibility', vis(show.tracks));
    for (const id of STRAVA_HEAT_LAYER_IDS) this.map.setLayoutProperty(id, 'visibility', vis(show.heat));
    this.map.setLayoutProperty(STRAVA_HIT_LAYER_ID, 'visibility', vis(show.tracks || show.heat));
  }

  /** (Ri)aggiunge sorgente e strati: dopo ogni stile nuovo (rebuildStyle) e quando arrivano i dati. */
  applyToStyle(): void {
    try {
      this.applyNow();
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load (main.ts).
    }
  }

  private applyNow(): void {
    const src = this.map.getSource(STRAVA_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (!this.data.features.length) {
      for (const id of STRAVA_LAYER_IDS) if (this.map.getLayer(id)) this.map.removeLayer(id);
      if (src) this.map.removeSource(STRAVA_SOURCE_ID);
      return;
    }
    if (src) src.setData(this.data);
    else this.map.addSource(STRAVA_SOURCE_ID, stravaSource(this.data));
    if (!this.map.getLayer(STRAVA_HIT_LAYER_ID)) for (const l of stravaLayers(this.o.show)) this.map.addLayer(l, this.o.beforeLayer());
  }

  private setData(list: StravaActivity[]): void {
    this.data = toFeatureCollection(list);
    this.applyToStyle();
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
      legend: categoryCounts(list),
      busy: this.busy,
      message: this.message,
    });
  }

  private popup(e: maplibregl.MapLayerMouseEvent): void {
    const f = e.features?.[0];
    if (!f) return;
    const p = f.properties as unknown as TrackProps;
    const id = Number(p.id);
    const cat = CATEGORIES.find((c) => c.id === sportCategory(String(p.sport))) ?? CATEGORIES[CATEGORIES.length - 1];
    const others = new Set((e.features ?? []).map((x) => (x.properties as { id: number }).id)).size - 1;
    const content = h('div', { class: 'strava-pop' }, [
      h('strong', {}, [String(p.name)]),
      h('div', { class: 'strava-pop-meta' }, [h('span', { class: 'strava-swatch', style: `background:${cat.color}` }), `${cat.label} · ${fmtActivity.date(String(p.start))}`]),
      h('div', {}, [`${fmtActivity.km(Number(p.distanceM))} · ${fmtActivity.gain(Number(p.gainM))} · ${fmtActivity.duration(Number(p.movingS))}`]),
      others > 0 ? h('div', { class: 'strava-pop-more' }, [`Qui passano altre ${others} attività: avvicinati per sceglierle.`]) : null,
      // Brand guidelines Strava: collegamenti ai dati originali con il testo "View on Strava", grassetto o arancio #FC5200.
      Number.isFinite(id) ? h('a', { class: 'strava-view', href: `https://www.strava.com/activities/${id}`, target: '_blank', rel: 'noopener' }, ['View on Strava']) : null,
    ]);
    new maplibregl.Popup({ closeButton: true, maxWidth: '280px', className: 'strava-popup' }).setLngLat(e.lngLat).setDOMContent(content).addTo(this.map);
  }
}
