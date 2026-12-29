import type * as maplibregl from 'maplibre-gl';
import { LABELS_SOURCE_ID } from '../map/labels';

const PLACE_NAME: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'name:it'], ['get', 'name']];

/**
 * Solo con il meteo: coste, confini di stato e di regione (sopra pioggia e nuvole) e le città principali anche da molto
 * lontano (i nomi soliti partono da zoom 7). Dagli stessi dati OpenFreeMap dei nomi.
 */
export const METEO_MAP_LAYERS: maplibregl.LayerSpecification[] = [
  { id: 'meteo-coast', type: 'line', source: LABELS_SOURCE_ID, 'source-layer': 'water', filter: ['in', ['get', 'class'], ['literal', ['ocean', 'lake']]], paint: { 'line-color': '#7d6b4c', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 10, 1.3] } },
  { id: 'meteo-region', type: 'line', source: LABELS_SOURCE_ID, 'source-layer': 'boundary', minzoom: 5, filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#5b4a63', 'line-opacity': 0.55, 'line-width': 0.9, 'line-dasharray': [3, 2] } },
  { id: 'meteo-border', type: 'line', source: LABELS_SOURCE_ID, 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#3f3148', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 10, 2.2] } },
  {
    id: 'meteo-city',
    type: 'symbol',
    source: LABELS_SOURCE_ID,
    'source-layer': 'place',
    maxzoom: 7,
    // Più lontano, solo le maggiori.
    filter: ['step', ['zoom'], ['all', ['==', ['get', 'class'], 'city'], ['<=', ['get', 'rank'], 3]], 5, ['all', ['==', ['get', 'class'], 'city'], ['<=', ['get', 'rank'], 6]], 6, ['==', ['get', 'class'], 'city']],
    layout: { 'text-field': PLACE_NAME, 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'symbol-sort-key': ['get', 'rank'] },
    paint: { 'text-color': '#111417', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
  },
];

type PaintProp = Parameters<maplibregl.Map['setPaintProperty']>[1];
type PaintValue = Parameters<maplibregl.Map['setPaintProperty']>[2];

/** Strati nascosti con il meteo aperto: restano foto o cartina, rilievo, nomi e strade. */
const HIDE = /^(trail-|road-track|osm-|c2c|skitour|ridge-osm|slope$|shadow$|topo-rock|topo-landcover|topo-landuse|contour|avalanche|snow-|mytracks|strava|route-selected|route-critical|shared-track|outing)/;

/**
 * Base di un solo bianco panna, mare e laghi compresi: il grigio freddo delle nuvole e i colori di pioggia, neve e vento
 * risaltano. Strade e fiumi appena accennati.
 */
const CREAM = '#f8f0dd';
const NEUTRAL: [layer: string, property: string, value: string | number][] = [
  ['background', 'background-color', CREAM],
  ['topo-water', 'fill-color', CREAM],
  ['topo-waterway', 'line-color', '#e3d6b8'],
  ['road-major', 'line-color', '#d3c19c'],
  ['road-major-casing', 'line-color', '#d3c19c'],
  ['road-minor', 'line-color', '#e4d7b9'],
  ['road-minor-casing', 'line-color', '#e4d7b9'],
  ['hillshade', 'hillshade-shadow-color', '#8a7556'],
  ['hillshade', 'hillshade-highlight-color', 'rgba(255, 253, 244, 0.25)'],
];

/** Nasconde il resto e mostra nomi e strade; `restore` rimette com'era. */
export class MapFocus {
  private saved = new Map<string, 'visible' | 'none'>();
  private on = false;
  private paint = new Map<string, { layer: string; property: PaintProp; value: unknown }>();

  constructor(
    private readonly map: maplibregl.Map,
    private readonly show: readonly string[],
  ) {
    // Strati aggiunti o riaccesi mentre il meteo è aperto (aggiornamenti periodici, stile ricostruito).
    map.on('styledata', () => {
      if (this.on) this.apply();
    });
  }

  focus(): void {
    this.on = true;
    this.saved.clear();
    this.paint.clear();
    this.apply();
  }

  restore(): void {
    this.on = false;
    for (const [id, v] of this.saved) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', v);
    this.saved.clear();
    for (const { layer, property, value } of this.paint.values()) if (this.map.getLayer(layer)) this.map.setPaintProperty(layer, property, value as PaintValue);
    this.paint.clear();
    for (const l of METEO_MAP_LAYERS) if (this.map.getLayer(l.id)) this.map.removeLayer(l.id);
  }

  private addLayers(): void {
    if (!this.map.getSource(LABELS_SOURCE_ID)) return;
    for (const l of METEO_MAP_LAYERS) {
      if (this.map.getLayer(l.id)) continue;
      // Le linee sotto i nomi; i nomi delle città in cima.
      const before = l.type === 'symbol' ? undefined : this.map.getLayersOrder().find((id) => this.map.getLayer(id)?.type === 'symbol');
      this.map.addLayer(l, before);
    }
  }

  /** Solo se diverso, altrimenti ogni modifica richiamerebbe se stessa con `styledata`. */
  private neutral(): void {
    for (const [layer, name, value] of NEUTRAL) {
      if (!this.map.getLayer(layer)) continue;
      const property = name as PaintProp;
      const now: unknown = this.map.getPaintProperty(layer, property);
      if (now === value) continue;
      this.paint.set(`${layer}|${name}`, { layer, property, value: now });
      this.map.setPaintProperty(layer, property, value);
    }
  }

  private apply(): void {
    this.neutral();
    this.addLayers();
    for (const l of this.map.getStyle()?.layers ?? []) {
      const want = HIDE.test(l.id) ? 'none' : this.show.includes(l.id) ? 'visible' : null;
      if (!want) continue;
      const now = (this.map.getLayoutProperty(l.id, 'visibility') as 'visible' | 'none' | undefined) ?? 'visible';
      if (now === want) continue;
      if (!this.saved.has(l.id)) this.saved.set(l.id, now);
      this.map.setLayoutProperty(l.id, 'visibility', want);
    }
  }
}
