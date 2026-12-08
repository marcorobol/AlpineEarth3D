import type { ExpressionSpecification, GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import { CATEGORIES } from './activities';

/**
 * Strati delle proprie attività Strava, posati sul terreno 3D (MapLibre disegna gli strati `line` in una
 * texture drappeggiata sul rilievo).
 *
 * Mappa di calore: MapLibre 6.21 drappeggia sul terreno solo background, fill, line, raster, hillshade e
 * color-relief (misurato nel codice della libreria, 2026-12-08): lo strato `heatmap` resterebbe a quota zero
 * sotto le montagne. Si usano quindi linee semitrasparenti sovrapposte: dove passano più tracce l'opacità
 * si somma (alone rosso che diventa arancio), con un'anima chiara che si accende solo dove i passaggi sono molti.
 */
export const STRAVA_SOURCE_ID = 'strava-activities';
export const STRAVA_TRACK_LAYER_IDS = ['strava-casing', 'strava-tracks'] as const;
export const STRAVA_HEAT_LAYER_IDS = ['strava-heat-glow', 'strava-heat-core'] as const;
/** Strato invisibile e largo per toccare le tracce col dito. */
export const STRAVA_HIT_LAYER_ID = 'strava-hit';
export const STRAVA_LAYER_IDS: readonly string[] = [...STRAVA_HEAT_LAYER_IDS, ...STRAVA_TRACK_LAYER_IDS, STRAVA_HIT_LAYER_ID];
export const STRAVA_ATTRIBUTION = '<a href="https://www.strava.com/" target="_blank" rel="noopener">Powered by Strava</a>';

const CATEGORY_COLOR = ['match', ['get', 'category'], ...CATEGORIES.flatMap((c) => [c.id, c.color]), '#f4f4f4'] as unknown as ExpressionSpecification;

const byZoom = (z8: number, z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.6], ['zoom'], 8, z8, 12, z12, 16, z16, 18, z16 * 1.6];

export function stravaSource(data: GeoJSON.FeatureCollection): GeoJSONSourceSpecification {
  // tolerance più bassa del predefinito (0,375): le polilinee riassuntive sono già semplificate da Strava.
  return { type: 'geojson', data, attribution: STRAVA_ATTRIBUTION, tolerance: 0.2 };
}

export function stravaLayers(show: { tracks: boolean; heat: boolean }): LayerSpecification[] {
  const vis = (on: boolean) => ({ visibility: on ? ('visible' as const) : ('none' as const), 'line-cap': 'round' as const, 'line-join': 'round' as const });
  return [
    {
      id: 'strava-heat-glow',
      type: 'line',
      source: STRAVA_SOURCE_ID,
      layout: vis(show.heat),
      paint: { 'line-color': '#ff3300', 'line-opacity': 0.16, 'line-width': byZoom(3, 5, 12), 'line-blur': byZoom(1.5, 2.5, 6) },
    },
    {
      id: 'strava-heat-core',
      type: 'line',
      source: STRAVA_SOURCE_ID,
      layout: vis(show.heat),
      paint: { 'line-color': '#ffe27a', 'line-opacity': 0.14, 'line-width': byZoom(0.8, 1.4, 3) },
    },
    {
      id: 'strava-casing',
      type: 'line',
      source: STRAVA_SOURCE_ID,
      layout: vis(show.tracks),
      paint: { 'line-color': '#12161a', 'line-opacity': 0.55, 'line-width': byZoom(2.4, 3.6, 6.5) },
    },
    {
      id: 'strava-tracks',
      type: 'line',
      source: STRAVA_SOURCE_ID,
      layout: vis(show.tracks),
      paint: { 'line-color': CATEGORY_COLOR, 'line-width': byZoom(1.2, 2, 3.8) },
    },
    {
      id: STRAVA_HIT_LAYER_ID,
      type: 'line',
      source: STRAVA_SOURCE_ID,
      layout: vis(show.tracks || show.heat),
      paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 18 },
    },
  ];
}
