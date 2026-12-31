import * as maplibregl from 'maplibre-gl';
import { SELECTED_COLOR } from '../ui/skitourCard';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import { decodePolyline } from '../strava/polyline';
import { CATEGORIES, fmtActivity, sportCategory, toFeatureCollection, tracksBounds, type ActivitySummary, type TrackProps } from '../strava/activities';
import { addRouteProfile, clearRouteProfile } from '../profile/panel';
import { dimTracks } from '../map/dimTracks';
import { trackLayers, trackSource, type TrackLayerIds } from './layers';

export interface TrackOverlayOptions {
  map: maplibregl.Map;
  ids: TrackLayerIds;
  show: { tracks: boolean; heat: boolean };
  attribution?: string;
  /** Dati che non si possono conservare (API Strava, al più 7 giorni): non si salvano con le aree offline. */
  temporary?: boolean;
  /** Strato prima del quale inserire le tracce (i nomi restano sopra). */
  beforeLayer(): string | undefined;
  /** Se c'è, la scheda dell'attività ha il pulsante «Condividi questa traccia». */
  onShare?(): void;
  /** Se c'è, la scheda ha il collegamento all'attività originale e da dove viene. */
  origin?(id: string): { href: string; label: string; note?: string };
  /** Se c'è, nella scheda si può cambiare lo sport. */
  sports?: { choices: [string, string][]; set(id: string, sport: string): void };
  /** Se c'è, la scheda ha la freccia per tornare all'elenco delle attività. */
  onList?(current: string): void;
}

/**
 * Un insieme di tracce sulla mappa: sorgente GeoJSON, strati (tracce per sport e mappa di calore), visibilità,
 * popup e inquadratura. Usato per le attività dell'API Strava e per quelle importate da file.
 */
export class TrackOverlay {
  private data: GeoJSON.FeatureCollection<GeoJSON.LineString, TrackProps> = { type: 'FeatureCollection', features: [] };
  private readonly map: maplibregl.Map;
  private card: OpenCard | null = null;
  private list: ActivitySummary[] = [];
  /** Attività della scheda aperta. */
  selectedId: string | null = null;

  constructor(private readonly o: TrackOverlayOptions) {
    this.map = o.map;
    this.map.on('click', o.ids.hit, (e) => this.popup(e));
    closeOnOtherCard(this, () => this.card?.close());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.card?.close();
    });
    this.map.on('mouseenter', o.ids.hit, () => (this.map.getCanvas().style.cursor = 'pointer'));
    this.map.on('mouseleave', o.ids.hit, () => (this.map.getCanvas().style.cursor = ''));
  }

  get count(): number {
    return this.data.features.length;
  }

  /** Traccia della scheda aperta, [lng, lat], o null. */
  selectedTrack(): { name: string; coords: [number, number][] } | null {
    const a = this.selectedId === null ? undefined : this.list.find((x) => String(x.id) === this.selectedId);
    return a ? { name: a.name, coords: decodePolyline(a.polyline) } : null;
  }

  setActivities(list: ActivitySummary[]): void {
    this.list = list;
    this.data = toFeatureCollection(list);
    if (!this.data.features.length) this.map.getCanvas().style.cursor = '';
    this.applyToStyle();
  }

  /** Riquadro [O, S, E, N] di tutte le tracce, o null. */
  bounds(): [number, number, number, number] | null {
    return tracksBounds(this.data);
  }

  fit(): void {
    const b = tracksBounds(this.data);
    if (b) this.map.fitBounds(b, { padding: 60, pitch: Math.min(this.map.getPitch(), 50), duration: 1500, maxZoom: 15 });
  }

  setShow(show: { tracks: boolean; heat: boolean }): void {
    this.o.show = show;
    if (!this.map.getLayer(this.o.ids.hit)) return this.applyToStyle();
    const vis = (on: boolean) => (on ? 'visible' : 'none');
    for (const id of this.o.ids.tracks) this.map.setLayoutProperty(id, 'visibility', vis(show.tracks));
    for (const id of this.o.ids.heat) this.map.setLayoutProperty(id, 'visibility', vis(show.heat));
    this.map.setLayoutProperty(this.o.ids.hit, 'visibility', vis(show.tracks || show.heat));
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
    const { ids } = this.o;
    const src = this.map.getSource(ids.source) as maplibregl.GeoJSONSource | undefined;
    if (!this.data.features.length) {
      this.card?.close();
      for (const id of ids.all) if (this.map.getLayer(id)) this.map.removeLayer(id);
      if (src) this.map.removeSource(ids.source);
      return;
    }
    if (src) src.setData(this.data);
    else this.map.addSource(ids.source, trackSource(this.data, this.o.attribution));
    if (!this.map.getLayer(ids.hit)) for (const l of trackLayers(ids, this.o.show)) this.map.addLayer(l, this.o.beforeLayer());
  }

  private popup(e: maplibregl.MapLayerMouseEvent): void {
    const f = e.features?.[0];
    if (!f) return;
    const others = new Set((e.features ?? []).map((x) => (x.properties as { id: number | string }).id)).size - 1;
    this.openCard(f.properties as unknown as TrackProps, others);
  }

  /** Dall'elenco: apre la scheda dell'attività e la inquadra nello spazio lasciato libero dalla scheda. */
  show(id: string): void {
    const p = this.data.features.find((f) => String(f.properties.id) === id);
    const bounds = p && tracksBounds({ type: 'FeatureCollection', features: [p] });
    if (!p || !bounds) return;
    this.openCard(p.properties, 0);
    const box = this.card?.el.getBoundingClientRect();
    // Computer: scheda a sinistra; telefono: foglio in basso fino a metà schermo (si misura così, non la scheda, che
    // cresce quando arriva il profilo).
    const wide = window.innerWidth > 760;
    const padding = { top: wide ? 70 : 100, right: 70, bottom: wide ? 60 : window.innerHeight / 2 + 20, left: wide && box ? box.right + 30 : 30 };
    this.map.fitBounds(bounds, { padding, pitch: Math.min(this.map.getPitch(), 50), duration: 1200, maxZoom: 15 });
  }

  /** Chiude la scheda se è di questa attività (eliminata). */
  forget(id: string): void {
    if (this.selectedId === id) this.card?.close();
  }

  private openCard(p: TrackProps, others: number): void {
    const stravaId = p.stravaId === undefined ? NaN : Number(p.stravaId);
    const cat = CATEGORIES.find((c) => c.id === sportCategory(String(p.sport))) ?? CATEGORIES[CATEGORIES.length - 1];
    const date = fmtActivity.date(String(p.start));
    const figures = [fmtActivity.km(Number(p.distanceM)), fmtActivity.gain(Number(p.gainM)), Number(p.movingS) > 0 ? fmtActivity.duration(Number(p.movingS)) : ''].filter(Boolean);
    const origin = this.o.origin?.(String(p.id));
    const swatch = h('span', { class: 'strava-swatch', style: `background:${cat.color}` });
    const meta = document.createTextNode(date ? `${cat.label} · ${date}` : cat.label);
    const content = h('div', { class: 'strava-pop', ...(this.o.temporary ? { 'data-temporary': 'true' } : {}) }, [
      h('strong', {}, [String(p.name)]),
      h('div', { class: 'strava-pop-meta' }, [swatch, meta]),
      this.sportSelect(String(p.id), String(p.sport), (sport) => {
        const c = CATEGORIES.find((x) => x.id === sportCategory(sport)) ?? CATEGORIES[CATEGORIES.length - 1];
        swatch.style.background = c.color;
        meta.textContent = date ? `${c.label} · ${date}` : c.label;
      }),
      h('div', {}, [figures.join(' · ')]),
      others > 0 ? h('div', { class: 'strava-pop-more' }, [`Qui passano altre ${others} attività: avvicinati per sceglierle.`]) : null,
      // Brand guidelines Strava: collegamenti ai dati originali con il testo "View on Strava", grassetto o arancio #FC5200.
      Number.isFinite(stravaId) && stravaId > 0
        ? h('a', { class: 'strava-view', href: `https://www.strava.com/activities/${stravaId}`, target: '_blank', rel: 'noopener' }, ['View on Strava'])
        : null,
      origin?.note ? h('div', { class: 'strava-pop-meta' }, [origin.note]) : null,
      origin ? h('a', { class: 'strava-view', href: origin.href, target: '_blank', rel: 'noopener' }, [origin.label]) : null,
      this.o.onShare ? h('button', { type: 'button', class: 'card-share', onclick: this.o.onShare }, ['Condividi questa traccia']) : null,
    ]);
    // Scheda fissa a sinistra o in basso, come per gli itinerari: il fumetto sul punto del clic copriva la mappa.
    this.card?.close();
    this.card = openBottomCard(this.map, content, 'Attività scelta', this, () => {
      this.card = null;
      this.clearSelected();
    }, this.o.onList ? h('button', { type: 'button', class: 'card-head card-back', onclick: () => this.o.onList?.(String(p.id)) }, ['‹ Tutte le mie attività']) : null);
    this.select(String(p.id));
    const track = this.selectedTrack();
    if (track) addRouteProfile(content, async () => [track.coords], content.querySelector('.card-share'));
  }

  private sportSelect(id: string, sport: string, changed: (sport: string) => void): HTMLElement | null {
    const o = this.o.sports;
    if (!o) return null;
    // Uno sport fuori elenco (nome scritto nel file) resta selezionabile com'è.
    const choices: [string, string][] = o.choices.some(([v]) => v === sport) ? o.choices : [[sport, sport], ...o.choices];
    const select = h('select', { 'aria-label': 'Sport dell’attività' }, choices.map(([value, label]) => h('option', { value }, [label])));
    select.value = sport;
    select.addEventListener('change', () => {
      o.set(id, select.value);
      changed(select.value);
    });
    return h('label', { class: 'strava-pop-sport' }, ['Sport ', select]);
  }

  /** Traccia scelta più grossa, in giallo su bordo scuro come per gli itinerari (src/ui/skitourCard.ts, SELECTED_COLOR). */
  private select(id: string): void {
    this.clearSelected();
    this.selectedId = id;
    const { source } = this.o.ids;
    const filter: maplibregl.ExpressionSpecification = ['==', ['to-string', ['get', 'id']], id];
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const before = this.o.beforeLayer();
    this.map.addLayer({ id: `${source}-selected-casing`, type: 'line', source, filter, layout, paint: { 'line-color': '#1b1b1b', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 6, 15, 12] } }, before);
    this.map.addLayer({ id: `${source}-selected`, type: 'line', source, filter, layout, paint: { 'line-color': SELECTED_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7.5] } }, before);
    dimTracks(this.map, this, true);
  }

  private clearSelected(): void {
    this.selectedId = null;
    dimTracks(this.map, this, false);
    clearRouteProfile();
    const { source } = this.o.ids;
    for (const id of [`${source}-selected`, `${source}-selected-casing`]) if (this.map.getLayer(id)) this.map.removeLayer(id);
  }
}
