import * as maplibregl from 'maplibre-gl';
import { SKITOUR_HIT_LAYERS, SKITOURS_SOURCE_ID, skiGradeColor, skitourAuthorsUrl, skitourFacts, skitourUrl, type SkitourProps } from '../map/skitours';
import { ALPINE_HIT_LAYERS, ALPINE_SOURCE_ID, alpineFacts, type AlpineProps } from '../map/alpine';
import { LICENSE_CC_BY_SA_4, SKITOUR_FR_COLOR, SKITOUR_FR_HIT_LAYERS, SKITOUR_FR_SOURCE_ID, skitourFrFacts, skitourFrUrl, type SkitourFrProps } from '../map/skitourFr';
import { CLUB_SKI_COLOR, CLUB_SKI_HIT_LAYERS, CLUB_SKI_SOURCE_ID, clubRoutes, clubZone, sacGrade, type ClubRoute, type ClubSegmentProps } from '../map/clubSki';
import { CLUB_REPO_URL } from '../config/clubSki';
import { addRouteProfile, clearRouteProfile } from '../profile/panel';
import { routeFromTiles, type Match } from '../profile/tiles';
import { DOT_LAYERS, dimTracks, tracksDimmed } from '../map/dimTracks';
import type { OutingTrack } from '../../worker/c2c';
import { h } from './dom';
import { closeOnOtherCard, openBottomCard, type OpenCard } from './bottomCard';

/** Tracce delle uscite dell'itinerario aperto nella scheda (dal Worker, /c2c/...). */
export const OUTINGS_SOURCE_ID = 'c2c-outings';
export const OUTINGS_LAYER_IDS = ['c2c-outings-casing', 'c2c-outings'] as const;
const OUTING_COLORS = ['#7a2a9e', '#1f6fd1', '#0f8a6a'];

const fmtDate = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
};
const LICENSE_URL: Record<string, string> = { 'CC-BY-NC-ND-3.0': 'https://creativecommons.org/licenses/by-nc-nd/3.0/deed.it', 'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/deed.it' };
export const SKI_GRADE_URL = 'https://www.camptocamp.org/articles/107675/it/aiuto-guida-valutazione-delle-difficolta-in-sci-snowboard-ciaspole';

/**
 * Mappa di Skitourenguru (rischio valanghe degli itinerari, calcolato da loro) centrata sul punto; null fuori dalle Alpi.
 * Solo un link: i parametri `x`, `y`, `z`, `epsg` sono quelli letti dal sito (verificati il 2026-12-28).
 */
export function skitourenguruUrl(lng: number, lat: number): string | null {
  if (lng < 5 || lng > 16.5 || lat < 43.5 || lat > 48.3) return null;
  return `https://www.skitourenguru.com/?x=${lng.toFixed(5)}&y=${lat.toFixed(5)}&z=13&epsg=4326`;
}

/** Tutti i tratti di un itinerario dei club alpini, evidenziati come gli altri itinerari scelti. */
export function clubSelectedLayers(route: number): maplibregl.LayerSpecification[] {
  const filter: maplibregl.ExpressionSpecification = ['in', ` ${route} `, ['get', 'r']];
  return selectedLayers(CLUB_SKI_SOURCE_ID, 0).map((l) => ({ ...l, filter }) as maplibregl.LayerSpecification);
}

/** Righe della scheda: bollino e grado sciistico rimandano alla spiegazione della scala. */
export function gradeFact(row: string, ski?: string): HTMLElement {
  if (!ski || !row.startsWith(`Sci ${ski}`)) return h('div', {}, [row]);
  const dot = h('span', { class: 'ski-grade-dot', 'aria-hidden': 'true' });
  dot.style.backgroundColor = skiGradeColor(ski);
  return h('div', {}, [
    h('a', { class: 'ski-grade-link', href: SKI_GRADE_URL, target: '_blank', rel: 'noopener', 'aria-label': `Sci ${ski}: spiegazione della scala di difficoltà` }, [dot, `Sci ${ski}`]),
    row.slice(`Sci ${ski}`.length),
  ]);
}

export function outingsCollection(outings: OutingTrack[]): GeoJSON.FeatureCollection<GeoJSON.MultiLineString, { i: number; color: string }> {
  return {
    type: 'FeatureCollection',
    features: outings.map((o, i) => ({ type: 'Feature', properties: { i, color: OUTING_COLORS[i % OUTING_COLORS.length] }, geometry: { type: 'MultiLineString', coordinates: o.coordinates } })),
  };
}

// L'ordine non conta per il tocco: decide lo strato disegnato più in alto.
const byId = (id: number): Match => (q) => Number(q.id) === id;

const HIT_LAYERS = [...SKITOUR_HIT_LAYERS, ...SKITOUR_FR_HIT_LAYERS, ...CLUB_SKI_HIT_LAYERS, ...ALPINE_HIT_LAYERS];
/** Itinerario della scheda aperta, in grassetto sopra gli altri. */
export const SELECTED_LAYER_IDS = ['route-selected-casing', 'route-selected', 'route-selected-point'] as const;

/** Colore dell'itinerario scelto: giallo su bordo scuro, diverso da tutte le tracce (arancione, petrolio, rosso). */
export const SELECTED_COLOR = '#ffd21f';

/**
 * Strati che evidenziano l'itinerario `id` dell'archivio `source`: traccia spessa gialla su bordo scuro (strato
 * `track`) e, se c'è `pointLayer` (Camptocamp: tutti gli itinerari hanno un punto, non tutti la traccia), un anello
 * attorno al punto.
 */
export function selectedLayers(source: string, id: number, pointLayer?: string): maplibregl.LayerSpecification[] {
  const filter: maplibregl.ExpressionSpecification = ['==', ['to-number', ['get', 'id']], id];
  const track = { source, 'source-layer': 'track', filter };
  const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return [
    { ...track, id: SELECTED_LAYER_IDS[0], type: 'line', layout: lineLayout, paint: { 'line-color': '#1b1b1b', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 6, 15, 12] } },
    { ...track, id: SELECTED_LAYER_IDS[1], type: 'line', layout: lineLayout, paint: { 'line-color': SELECTED_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7.5] } },
    ...(pointLayer ? [{ source, 'source-layer': pointLayer, filter, id: SELECTED_LAYER_IDS[2], type: 'circle', paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 11, 'circle-stroke-color': SELECTED_COLOR, 'circle-stroke-width': 3.5 } } as maplibregl.LayerSpecification] : []),
  ] as maplibregl.LayerSpecification[];
}

/**
 * Spazio libero della mappa accanto alla scheda: a sinistra se la scheda è stretta rispetto alla mappa (schermi
 * larghi), sotto se occupa quasi tutta la larghezza (telefono). Margini fissi per titolo, colonna a destra e fascia
 * in basso. Pura, per i test.
 */
export function freePadding(map: { width: number; height: number }, card: { left: number; top: number; right: number; bottom: number }): { top: number; right: number; bottom: number; left: number } {
  const pad = { top: 90, right: 72, bottom: 70, left: 24 };
  if (card.right - card.left < map.width * 0.6) pad.left = Math.max(pad.left, card.right + 16);
  else pad.bottom = Math.max(pad.bottom, map.height - card.top + 16);
  return pad;
}

/**
 * Scheda degli itinerari di scialpinismo Camptocamp: clic su punto o traccia → dati dell'itinerario e, se c'è il
 * Worker, le ultime uscite con traccia GPS, disegnate finché la scheda resta aperta. Stessa scheda, senza uscite,
 * per i topo skitour.fr. La scheda è un riquadro fisso (a sinistra, o in basso sul telefono), non un fumetto sul
 * punto del clic: la mappa si sposta perché l'itinerario scelto resti visibile accanto.
 */
export class SkitourCard {
  private card: OpenCard | null = null;
  private request = 0;
  /** Itinerario della scheda aperta, per il link di condivisione (`a.`, `s.`, `f.` + id). */
  selected: string | null = null;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
    private readonly onShare: () => void = () => undefined,
  ) {
    map.on('click', (e) => this.open(e));
    closeOnOtherCard(this, () => this.close());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.card) this.close();
    });
    for (const id of HIT_LAYERS) {
      map.on('mouseenter', id, () => {
        if (!(tracksDimmed(map) && DOT_LAYERS.includes(id))) map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    }
  }

  private open(e: maplibregl.MapMouseEvent): void {
    // I pallini nascosti non si toccano; le tracce attenuate sì.
    const hidden = tracksDimmed(this.map) ? DOT_LAYERS : [];
    const layers = HIT_LAYERS.filter((id) => this.map.getLayer(id) && !hidden.includes(id));
    if (!layers.length) return;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [
      [e.point.x - 6, e.point.y - 6],
      [e.point.x + 6, e.point.y + 6],
    ];
    const f = this.map.queryRenderedFeatures(box, { layers })[0];
    if (f) this.showFeature(f, e.lngLat);
  }

  /**
   * Riapre l'itinerario di un link condiviso: servono le tessere dell'inquadratura, quindi si riprova alle pause della
   * mappa. La vista non si sposta. Restituisce false se l'itinerario non c'è in questa vista.
   */
  async openRoute(code: string): Promise<boolean> {
    const [kind, id] = code.split('.');
    if (kind === 'c') return this.openClubRoute(Number(id));
    const source = kind === 'a' ? ALPINE_SOURCE_ID : kind === 'f' ? SKITOUR_FR_SOURCE_ID : SKITOURS_SOURCE_ID;
    const same: maplibregl.ExpressionSpecification = ['==', ['to-number', ['get', 'id']], Number(id)];
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise<void>((done) => {
        const t = setTimeout(done, 5000);
        void this.map.once('idle', () => {
          clearTimeout(t);
          done();
        });
        this.map.triggerRepaint();
      });
      if (!this.map.getSource(source)) continue;
      for (const sourceLayer of ['point', 'start', 'track']) {
        const [f] = this.map.querySourceFeatures(source, { sourceLayer, filter: same });
        if (!f) continue;
        this.showFeature({ source, properties: f.properties } as maplibregl.MapGeoJSONFeature);
        return true;
      }
    }
    return false;
  }

  /** Aspetta una pausa della mappa (al più 5 s), perché le tessere dell'inquadratura arrivino. */
  private async settle(): Promise<void> {
    await new Promise<void>((done) => {
      const t = setTimeout(done, 5000);
      void this.map.once('idle', () => {
        clearTimeout(t);
        done();
      });
      this.map.triggerRepaint();
    });
  }

  private async openClubRoute(route: number): Promise<boolean> {
    for (let attempt = 0; attempt < 6; attempt++) {
      await this.settle();
      if (!this.map.getSource(CLUB_SKI_SOURCE_ID)) continue;
      const [f] = this.map.querySourceFeatures(CLUB_SKI_SOURCE_ID, { sourceLayer: 'track', filter: ['in', ` ${route} `, ['get', 'r']] });
      if (!f) continue;
      const p = f.properties as ClubSegmentProps;
      const found = clubRoutes(p.routes).find((r) => r.id === route);
      if (!found) continue;
      this.showClub(found, p.zone);
      return true;
    }
    return false;
  }

  /** Un tratto può essere comune a più itinerari: in quel caso la scheda li elenca e si sceglie. */
  private showClubSegment(p: ClubSegmentProps, at?: maplibregl.LngLat): void {
    const routes = clubRoutes(p.routes);
    if (!routes.length) return;
    if (routes.length === 1) return this.showClub(routes[0], p.zone, at);
    const list = routes.map((r) => h('button', { type: 'button', class: 'club-route', onclick: () => this.showClub(r, p.zone, at) }, [sacGrade(r.diff) ? `${r.name} · ${sacGrade(r.diff)}` : r.name]));
    this.show(h('div', { class: 'strava-pop' }, [h('strong', {}, [`${routes.length} itinerari passano di qui`]), ...list, clubCredit(p.zone)]), false);
  }

  private showClub(route: ClubRoute, zone: string, at?: maplibregl.LngLat): void {
    const grade = sacGrade(route.diff);
    const content = h('div', { class: 'strava-pop' }, [
      h('strong', {}, [route.name]),
      h('div', {}, [grade ? `Difficoltà scialpinistica ${grade}` : 'Difficoltà non indicata']),
      clubCredit(zone),
    ]);
    this.show(this.withRisk(content, at));
    this.select(clubSelectedLayers(route.id));
    this.selected = `c.${route.id}`;
    this.profile(CLUB_SKI_SOURCE_ID, (q) => String(q.r).includes(` ${route.id} `), at);
  }

  private showFeature(f: maplibregl.MapGeoJSONFeature, at?: maplibregl.LngLat): void {
    if (f.source === CLUB_SKI_SOURCE_ID) return this.showClubSegment(f.properties as ClubSegmentProps, at);
    if (f.source === SKITOUR_FR_SOURCE_ID) {
      const fp = f.properties as SkitourFrProps;
      this.show(this.withRisk(skitourFrContent(fp), at));
      this.select(selectedLayers(SKITOUR_FR_SOURCE_ID, Number(fp.id)));
      this.selected = `f.${Number(fp.id)}`;
      this.profile(SKITOUR_FR_SOURCE_ID, byId(Number(fp.id)), at);
      if (at) this.reveal(SKITOUR_FR_SOURCE_ID, Number(fp.id), at);
      return;
    }
    if (f.source === ALPINE_SOURCE_ID) {
      const ap = f.properties as AlpineProps;
      const outings = h('div', { class: 'skitour-outings' }, []);
      this.show(alpineContent(ap, outings));
      this.select(selectedLayers(ALPINE_SOURCE_ID, Number(ap.id), 'point'));
      this.selected = `a.${Number(ap.id)}`;
      this.profile(ALPINE_SOURCE_ID, byId(Number(ap.id)), at);
      if (at) this.reveal(ALPINE_SOURCE_ID, Number(ap.id), at);
      if (this.workerUrl) void this.loadOutings(ap.id, outings);
      return;
    }
    const p = f.properties as SkitourProps;
    const outings = h('div', { class: 'skitour-outings' }, []);
    const content = h('div', { class: 'strava-pop' }, [
      h('a', { class: 'route-card-title', href: skitourUrl(p.id), target: '_blank', rel: 'noopener' }, [p.name ?? 'Itinerario']),
      ...skitourFacts(p).map((row) => gradeFact(row, p.ski)),
      outings,
      h('div', { class: 'skitour-credit' }, [
        '© Camptocamp.org e ',
        h('a', { href: skitourAuthorsUrl(p.id), target: '_blank', rel: 'noopener' }, ['autori']),
        ', ',
        // Camptocamp chiede autore, link al documento, nome e link della licenza (articolo 106728, "Copy from Camptocamp").
        h('a', { href: LICENSE_URL['CC-BY-SA-3.0'], target: '_blank', rel: 'noopener' }, ['CC BY-SA 3.0']),
        '.',
      ]),
    ]);
    this.show(this.withRisk(content, at));
    this.select(selectedLayers(SKITOURS_SOURCE_ID, Number(p.id), 'point'));
    this.selected = `s.${Number(p.id)}`;
    this.profile(SKITOURS_SOURCE_ID, byId(Number(p.id)), at);
    if (at) this.reveal(SKITOURS_SOURCE_ID, Number(p.id), at);
    if (this.workerUrl) void this.loadOutings(p.id, outings);
  }

  /** Aggiunge il link alla zona su Skitourenguru: il punto toccato, o il centro della vista per un itinerario da link. */
  private withRisk(content: HTMLElement, at?: maplibregl.LngLat): HTMLElement {
    const c = at ?? this.map.getCenter();
    const url = skitourenguruUrl(c.lng, c.lat);
    if (url) content.append(h('a', { class: 'route-card-risk', href: url, target: '_blank', rel: 'noopener' }, ['Rischio valanghe in questa zona su Skitourenguru ↗']));
    return content;
  }

  /** Profilo dell'itinerario scelto, dalle tessere dell'archivio (quelle a schermo ne hanno solo dei pezzi). */
  private profile(source: string, match: Match, at?: maplibregl.LngLat): void {
    const content = this.card?.el.querySelector<HTMLElement>('.strava-pop');
    const url = (this.map.getStyle().sources[source] as { url?: string } | undefined)?.url?.replace('pmtiles://', '');
    if (!content || !url) return;
    addRouteProfile(
      content,
      async () => {
        const seeds: [number, number][] = at ? [[at.lng, at.lat]] : [];
        for (const f of this.map.querySourceFeatures(source, { sourceLayer: 'track' })) {
          if (!match(f.properties ?? {})) continue;
          const g = f.geometry;
          const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
          for (const l of lines) for (const c of l) seeds.push([c[0], c[1]]);
        }
        return routeFromTiles(url, seeds, match);
      },
      content.querySelector('.skitour-credit'),
    );
  }

  private show(content: HTMLElement, share = true): void {
    this.close();
    if (share) content.append(h('button', { type: 'button', class: 'card-share', onclick: this.onShare }, ['Condividi questo itinerario']));
    // Sui telefoni la scheda è un foglio in basso come il menu Livelli, e trascinarla giù la chiude.
    this.card = openBottomCard(this.map, content, 'Itinerario scelto', this, () => {
      this.card = null;
      this.clearTracks();
    });
  }

  close(): void {
    if (this.card) this.card.close();
    else this.clearTracks();
  }

  /**
   * Sposta la mappa (senza avvicinarla) se l'itinerario scelto cade sotto la scheda o fuori dalla vista: la traccia
   * caricata nelle tessere a schermo, o il punto del clic. Direzione e inclinazione restano.
   */
  private reveal(source: string, id: number, at: maplibregl.LngLat): void {
    if (!this.card) return;
    const coords: [number, number][] = [[at.lng, at.lat]];
    const same: maplibregl.ExpressionSpecification = ['==', ['to-number', ['get', 'id']], id];
    for (const f of this.map.querySourceFeatures(source, { sourceLayer: 'track', filter: same })) {
      const g = f.geometry;
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const l of lines) for (const c of l) coords.push([c[0], c[1]]);
    }
    const box = this.map.getContainer().getBoundingClientRect();
    const r = this.card.el.getBoundingClientRect();
    const pad = freePadding({ width: box.width, height: box.height }, { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top });
    if (pad.left + pad.right > box.width - 80 || pad.top + pad.bottom > box.height - 80) return;
    const inside = coords.every((c) => {
      const q = this.map.project(c);
      return q.x >= pad.left && q.x <= box.width - pad.right && q.y >= pad.top && q.y <= box.height - pad.bottom;
    });
    if (inside) return;
    const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
    this.map.fitBounds(bounds, { padding: pad, maxZoom: this.map.getZoom(), bearing: this.map.getBearing(), pitch: this.map.getPitch(), duration: 700 });
  }

  private async loadOutings(routeId: number, box: HTMLElement): Promise<void> {
    const req = ++this.request;
    box.replaceChildren(h('div', { class: 'skitour-outings-note' }, ['Cerco uscite con traccia…']));
    let data: { total: number; withTrack: number; outings: OutingTrack[] };
    try {
      const res = await fetch(`${this.workerUrl}/c2c/routes/${routeId}/outings`);
      if (!res.ok) throw new Error(String(res.status));
      data = (await res.json()) as typeof data;
    } catch {
      if (req === this.request) box.replaceChildren(h('div', { class: 'skitour-outings-note' }, ['Uscite non disponibili ora.']));
      return;
    }
    if (req !== this.request) return;
    const all = h('a', { href: `https://www.camptocamp.org/outings?r=${routeId}`, target: '_blank', rel: 'noopener' }, [`tutte le ${data.total} uscite`]);
    if (!data.outings.length) {
      box.replaceChildren(h('div', { class: 'skitour-outings-note' }, [data.total ? ['Nessuna uscita con traccia GPS (', all, ').'] : 'Nessuna uscita registrata.'].flat()));
      return;
    }
    this.showTracks(data.outings);
    // Chiuso di default: le uscite sono già tratteggiate sulla mappa; aprendo, data, autore e licenza di ciascuna.
    box.replaceChildren(
      h('details', { class: 'skitour-outings-list' }, [
      h('summary', { class: 'skitour-outings-title' }, [`${data.outings.length} uscite recenti con traccia GPS (tratteggiate)`]),
      ...data.outings.map((o, i) =>
        h('div', { class: 'skitour-outing' }, [
          h('span', { class: 'strava-swatch', style: `background:${OUTING_COLORS[i % OUTING_COLORS.length]}` }),
          h('a', { href: o.url, target: '_blank', rel: 'noopener' }, [fmtDate(o.date)]),
          ` · ${o.author} · `,
          h('a', { href: LICENSE_URL[o.license] ?? o.history, target: '_blank', rel: 'noopener' }, [o.license.replace(/-3\.0$/, '').replaceAll('-', ' ')]),
        ]),
      ),
      h('div', { class: 'skitour-outings-note' }, ['Tracce personali di quel giorno, non verificate (', all, ').']),
      ]),
    );
  }

  private showTracks(outings: OutingTrack[]): void {
    const data = outingsCollection(outings);
    const src = this.map.getSource(OUTINGS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else this.map.addSource(OUTINGS_SOURCE_ID, { type: 'geojson', data, attribution: 'Uscite: <a href="https://www.camptocamp.org" target="_blank" rel="noopener">Camptocamp.org</a> e autori (CC BY-NC-ND)' });
    if (this.map.getLayer(OUTINGS_LAYER_IDS[1])) return;
    this.map.addLayer({
      id: OUTINGS_LAYER_IDS[0],
      type: 'line',
      source: OUTINGS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6] },
    });
    this.map.addLayer({
      id: OUTINGS_LAYER_IDS[1],
      type: 'line',
      source: OUTINGS_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 15, 3.4], 'line-dasharray': [2, 1] },
    });
  }

  /** Disegna l'itinerario scelto sopra gli altri strati, finché la scheda resta aperta. */
  private select(layers: maplibregl.LayerSpecification[]): void {
    for (const l of layers) this.map.addLayer(l);
    dimTracks(this.map, this, true);
  }

  private clearTracks(): void {
    this.request++;
    this.selected = null;
    dimTracks(this.map, this, false);
    clearRouteProfile();
    for (const id of SELECTED_LAYER_IDS) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of OUTINGS_LAYER_IDS) if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(OUTINGS_SOURCE_ID)) this.map.removeSource(OUTINGS_SOURCE_ID);
  }
}

/**
 * Scheda di un topo skitour.fr. Le condizioni dell'API (https://skitour.fr/api/) chiedono il link alla risorsa e
 * l'autore; la licenza CC BY-SA 4.0 il nome e il link della licenza e l'indicazione delle modifiche.
 */
export function skitourFrContent(p: SkitourFrProps): HTMLElement {
  return h('div', { class: 'strava-pop' }, [
    h('a', { class: 'route-card-title', href: skitourFrUrl(p.id), target: '_blank', rel: 'noopener' }, [p.name ?? 'Topo']),
    ...skitourFrFacts(p).map((row) => gradeFact(row, p.ski)),
    h('div', { class: 'skitour-credit' }, [
      h('span', { class: 'strava-swatch', style: `background:${SKITOUR_FR_COLOR}` }),
      ` © ${p.author ? `${p.author} / ` : ''}`,
      h('a', { href: 'https://skitour.fr', target: '_blank', rel: 'noopener' }, ['skitour.fr']),
      ', ',
      h('a', { href: LICENSE_CC_BY_SA_4, target: '_blank', rel: 'noopener' }, ['CC BY-SA 4.0']),
      ' (traccia semplificata).',
    ]),
  ]);
}

/** Scheda di un itinerario di alpinismo Camptocamp: difficoltà d'insieme con il colore dei punti, credito e licenza come per lo scialpinismo. */
export function alpineContent(p: AlpineProps, outings: HTMLElement): HTMLElement {
  const rows = alpineFacts(p);
  return h('div', { class: 'strava-pop' }, [
    h('a', { class: 'route-card-title', href: skitourUrl(p.id), target: '_blank', rel: 'noopener' }, [p.name ?? 'Itinerario']),
    ...rows.map((row) => h('div', {}, [row])),
    outings,
    h('div', { class: 'skitour-credit' }, [
      '© Camptocamp.org e ',
      h('a', { href: skitourAuthorsUrl(p.id), target: '_blank', rel: 'noopener' }, ['autori']),
      ', ',
      h('a', { href: LICENSE_URL['CC-BY-SA-3.0'], target: '_blank', rel: 'noopener' }, ['CC BY-SA 3.0']),
      '.',
    ]),
  ]);
}

/** Titolare e licenza della zona, con il collegamento alla fonte. */
export function clubCredit(zone: string): HTMLElement {
  const z = clubZone(zone);
  return h('div', { class: 'skitour-credit' }, [
    h('span', { class: 'strava-swatch', style: `background:${CLUB_SKI_COLOR}` }),
    ` ${z.credit}, `,
    h('a', { href: z.licenseUrl, target: '_blank', rel: 'noopener' }, [z.license]),
    ' (',
    h('a', { href: CLUB_REPO_URL, target: '_blank', rel: 'noopener' }, ['dati']),
    ').',
  ]);
}
