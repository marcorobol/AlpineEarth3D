import * as maplibregl from 'maplibre-gl';
import { SKITOUR_HIT_LAYERS, SKITOURS_SOURCE_ID, skitourAuthorsUrl, skitourFacts, skitourUrl, type SkitourProps } from '../map/skitours';
import { LICENSE_CC_BY_SA_4, SKITOUR_FR_COLOR, SKITOUR_FR_HIT_LAYERS, SKITOUR_FR_SOURCE_ID, skitourFrFacts, skitourFrUrl, type SkitourFrProps } from '../map/skitourFr';
import type { OutingTrack } from '../../worker/c2c';
import { h } from './dom';

/** Tracce delle uscite dell'itinerario aperto nella scheda (dal Worker, /c2c/...). */
export const OUTINGS_SOURCE_ID = 'c2c-outings';
export const OUTINGS_LAYER_IDS = ['c2c-outings-casing', 'c2c-outings'] as const;
const OUTING_COLORS = ['#7a2a9e', '#1f6fd1', '#0f8a6a'];

const fmtDate = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
};
const LICENSE_URL: Record<string, string> = { 'CC-BY-NC-ND-3.0': 'https://creativecommons.org/licenses/by-nc-nd/3.0/deed.it', 'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/deed.it' };

export function outingsCollection(outings: OutingTrack[]): GeoJSON.FeatureCollection<GeoJSON.MultiLineString, { i: number; color: string }> {
  return {
    type: 'FeatureCollection',
    features: outings.map((o, i) => ({ type: 'Feature', properties: { i, color: OUTING_COLORS[i % OUTING_COLORS.length] }, geometry: { type: 'MultiLineString', coordinates: o.coordinates } })),
  };
}

const HIT_LAYERS = [...SKITOUR_HIT_LAYERS, ...SKITOUR_FR_HIT_LAYERS];
/** Itinerario della scheda aperta, in grassetto sopra gli altri. */
export const SELECTED_LAYER_IDS = ['route-selected-casing', 'route-selected', 'route-selected-point'] as const;

/** Colore dell'itinerario scelto: giallo su bordo scuro, diverso da tutte le tracce (arancione, petrolio, rosso). */
export const SELECTED_COLOR = '#ffd21f';

/**
 * Strati che evidenziano l'itinerario `id` della sorgente: traccia spessa gialla su bordo scuro; per la copia
 * Camptocamp anche un anello attorno al punto.
 */
export function selectedLayers(source: string, sourceLayer: string | undefined, id: number): maplibregl.LayerSpecification[] {
  const same: maplibregl.ExpressionSpecification = ['==', ['to-number', ['get', 'id']], id];
  const line: maplibregl.ExpressionSpecification = ['all', same, ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]]];
  const point: maplibregl.ExpressionSpecification = ['all', same, ['==', ['geometry-type'], 'Point']];
  const src = sourceLayer ? { source, 'source-layer': sourceLayer } : { source };
  const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return [
    { ...src, id: SELECTED_LAYER_IDS[0], type: 'line', filter: line, layout: lineLayout, paint: { 'line-color': '#1b1b1b', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 6, 15, 12] } },
    { ...src, id: SELECTED_LAYER_IDS[1], type: 'line', filter: line, layout: lineLayout, paint: { 'line-color': SELECTED_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7.5] } },
    // Il punto della copia Camptocamp (tutti gli itinerari ne hanno uno, non tutti la traccia).
    ...(sourceLayer ? [] : [{ ...src, id: SELECTED_LAYER_IDS[2], type: 'circle', filter: point, paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 11, 'circle-stroke-color': SELECTED_COLOR, 'circle-stroke-width': 3.5 } } as maplibregl.LayerSpecification]),
  ] as maplibregl.LayerSpecification[];
}

/**
 * Scheda degli itinerari di scialpinismo Camptocamp: clic su punto o traccia → dati dell'itinerario e, se c'è il
 * Worker, le ultime uscite con traccia GPS, disegnate finché la scheda resta aperta. Stessa scheda, senza uscite,
 * per i topo skitour.fr.
 */
export class SkitourCard {
  private popup: maplibregl.Popup | null = null;
  private request = 0;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
  ) {
    map.on('click', (e) => this.open(e));
    for (const id of HIT_LAYERS) {
      map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    }
  }

  private open(e: maplibregl.MapMouseEvent): void {
    const layers = HIT_LAYERS.filter((id) => this.map.getLayer(id));
    if (!layers.length) return;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [
      [e.point.x - 6, e.point.y - 6],
      [e.point.x + 6, e.point.y + 6],
    ];
    const f = this.map.queryRenderedFeatures(box, { layers })[0];
    if (!f) return;
    if (f.source === SKITOUR_FR_SOURCE_ID) {
      const fp = f.properties as SkitourFrProps;
      this.show(e.lngLat, skitourFrContent(fp));
      this.select(selectedLayers(SKITOUR_FR_SOURCE_ID, 'track', Number(fp.id)));
      return;
    }
    const p = f.properties as SkitourProps;
    const outings = h('div', { class: 'skitour-outings' }, []);
    const content = h('div', { class: 'strava-pop' }, [
      h('strong', {}, [p.name ?? 'Itinerario']),
      ...skitourFacts(p).map((row) => h('div', {}, [row])),
      h('div', { class: 'strava-pop-more' }, [p.track ? 'Traccia arancione: quella dell’itinerario, semplificata.' : 'Il punto è indicativo (non per forza partenza o cima): l’itinerario non ha una traccia.']),
      outings,
      h('a', { class: 'skitour-link', href: skitourUrl(p.id), target: '_blank', rel: 'noopener' }, ['Descrizione su Camptocamp']),
      h('div', { class: 'skitour-credit' }, [
        '© Camptocamp.org e ',
        h('a', { href: skitourAuthorsUrl(p.id), target: '_blank', rel: 'noopener' }, ['autori']),
        ', ',
        // Camptocamp chiede autore, link al documento, nome e link della licenza (articolo 106728, "Copy from Camptocamp").
        h('a', { href: LICENSE_URL['CC-BY-SA-3.0'], target: '_blank', rel: 'noopener' }, ['CC BY-SA 3.0']),
        '. Verifica condizioni e bollettino valanghe.',
      ]),
    ]);
    this.show(e.lngLat, content);
    this.select(selectedLayers(SKITOURS_SOURCE_ID, undefined, Number(p.id)));
    if (this.workerUrl) void this.loadOutings(p.id, outings);
  }

  private show(at: maplibregl.LngLat, content: HTMLElement): void {
    this.popup?.remove();
    const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '300px', className: 'strava-popup' }).setLngLat(at).setDOMContent(content).addTo(this.map);
    popup.on('close', () => {
      if (this.popup === popup) this.clearTracks();
    });
    this.popup = popup;
    this.clearTracks();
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
    box.replaceChildren(
      h('div', { class: 'skitour-outings-title' }, [`Tracce GPS di ${data.outings.length} uscite recenti`]),
      ...data.outings.map((o, i) =>
        h('div', { class: 'skitour-outing' }, [
          h('span', { class: 'strava-swatch', style: `background:${OUTING_COLORS[i % OUTING_COLORS.length]}` }),
          h('a', { href: o.url, target: '_blank', rel: 'noopener' }, [fmtDate(o.date)]),
          ` · ${o.author} · `,
          h('a', { href: LICENSE_URL[o.license] ?? o.history, target: '_blank', rel: 'noopener' }, [o.license.replace(/-3\.0$/, '').replaceAll('-', ' ')]),
        ]),
      ),
      h('div', { class: 'skitour-outings-note' }, ['Tracce personali di quel giorno, non verificate (', all, ').']),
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
  }

  private clearTracks(): void {
    this.request++;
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
    h('strong', {}, [p.name ?? 'Topo']),
    ...skitourFrFacts(p).map((row) => h('div', {}, [row])),
    h('div', { class: 'strava-pop-more' }, [h('span', { class: 'strava-swatch', style: `background:${SKITOUR_FR_COLOR}` }), ' Traccia del topo, semplificata.']),
    h('a', { class: 'skitour-link', href: skitourFrUrl(p.id), target: '_blank', rel: 'noopener' }, ['Topo su skitour.fr']),
    h('div', { class: 'skitour-credit' }, [
      `© ${p.author ? `${p.author} / ` : ''}`,
      h('a', { href: 'https://skitour.fr', target: '_blank', rel: 'noopener' }, ['skitour.fr']),
      ', ',
      h('a', { href: LICENSE_CC_BY_SA_4, target: '_blank', rel: 'noopener' }, ['CC BY-SA 4.0']),
      ' (traccia semplificata). Verifica condizioni e bollettino valanghe.',
    ]),
  ]);
}
