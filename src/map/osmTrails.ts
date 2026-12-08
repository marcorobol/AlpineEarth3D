import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { OSM_TRAILS_REGION } from '../config/osmTrails';

/**
 * Sentieri dal nostro archivio OpenStreetMap (Nord-Est): difficoltà CAI/SAC, ferrate, numeri di tutti i percorsi
 * (SAT, AVS, CAI) e Alte Vie. Strato `trail` con i campi di scripts/osm/extract_trails.py:
 * hw (highway), sac 1–6, ferrata, hk (numeri dei percorsi escursionistici, separati da ";"), long (itinerario lungo).
 * Fuori dal confine dell'estratto restano gli strati OpenFreeMap di trails.ts.
 */
export const OSM_TRAILS_SOURCE_ID = 'osm-trails';
export const OSM_TRAIL_LAYER_IDS = ['osm-trail-long', 'osm-trail-casing', 'osm-trail', 'osm-ferrata', 'osm-trail-ref'] as const;

/** Poligono del Nord-Est per l'espressione `within` (filtri degli strati OpenFreeMap). */
export const OSM_TRAILS_POLYGON: GeoJSON.Polygon = { type: 'Polygon', coordinates: [OSM_TRAILS_REGION] };

export const osmTrailsSource = (url: string): SourceSpecification => ({
  type: 'vector',
  url: `pmtiles://${url}`,
  attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> (sentieri)',
});

const FOOT = ['path', 'footway', 'steps', 'bridleway', 'via_ferrata', 'other'];
const width = (z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 18, z16 * 2];
const sac: ExpressionSpecification = ['coalesce', ['get', 'sac'], 0];
const isFerrata: ExpressionSpecification = ['==', ['get', 'ferrata'], 1];
/** Sentieri (non forestali né ciclabili) e ogni tratto di un percorso numerato. */
const footOrRoute: ExpressionSpecification = ['any', ['in', ['get', 'hw'], ['literal', FOOT]], ['has', 'hk']];

/**
 * Colori della difficoltà come nelle carte italiane: T1–T2 (E) rosso, T3 (EE) rosso scuro, T4–T6 (EE/EEA alpinistici)
 * nero a puntini; senza difficoltà indicata rosso come T2.
 */
const SAC_COLOR: ExpressionSpecification = ['step', sac, '#e2382f', 3, '#a3161a', 4, '#1b1b1b'];

export function osmTrailLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: OSM_TRAILS_SOURCE_ID, 'source-layer': 'trail', layout: { visibility } } as const;
  return [
    {
      // Alte Vie, Sentiero Italia, Via Alpina: fascia arancione sotto il sentiero.
      ...base,
      id: 'osm-trail-long',
      type: 'line',
      minzoom: 9,
      filter: ['has', 'long'],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ff8a2a', 'line-opacity': 0.55, 'line-width': width(3, 8) },
    },
    {
      // Alone chiaro: il tratteggio resta leggibile su roccia scura e bosco.
      ...base,
      id: 'osm-trail-casing',
      type: 'line',
      minzoom: 12,
      filter: ['all', footOrRoute, ['!', isFerrata]],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.35, 'line-width': width(2, 4.5) },
    },
    {
      ...base,
      id: 'osm-trail',
      type: 'line',
      minzoom: 9,
      filter: ['all', footOrRoute, ['!', isFerrata]],
      paint: {
        'line-color': SAC_COLOR,
        'line-opacity': 0.95,
        'line-width': width(0.7, 1.9),
        // Più fitto per i tratti alpinistici (T4+).
        'line-dasharray': ['step', sac, ['literal', [2, 1.4]], 4, ['literal', [0.8, 1.2]]],
      },
    },
    {
      // Ferrate: nere, più spesse, a trattini corti.
      ...base,
      id: 'osm-ferrata',
      type: 'line',
      minzoom: 11,
      filter: isFerrata,
      paint: { 'line-color': '#111111', 'line-width': width(1.4, 3), 'line-dasharray': [1, 0.7] },
    },
    {
      // Numero del sentiero su etichetta bianca, come i segnavia; con più percorsi sullo stesso tratto "601 · 627"
      // (separatore messo da build-trail-tiles.ts).
      ...base,
      id: 'osm-trail-ref',
      type: 'symbol',
      minzoom: 12,
      filter: ['has', 'hk'],
      layout: {
        visibility,
        'text-field': ['get', 'hk'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 10.5,
        'symbol-placement': 'line',
        'symbol-spacing': 300,
        'text-padding': 1,
        'text-max-angle': 90,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
      },
      paint: { 'text-color': ['case', isFerrata, '#111111', '#b3261e'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 },
    },
  ];
}

