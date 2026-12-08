import type { ExpressionSpecification, GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import { CATEGORIES } from '../strava/activities';

/**
 * Strati delle proprie attività (dall'API Strava o importate da file), posati sul terreno 3D: MapLibre disegna
 * gli strati `line` in una texture drappeggiata sul rilievo. Ogni insieme di tracce ha un prefisso proprio
 * (es. "strava", "mytracks") per sorgente e strati.
 *
 * Mappa di calore: MapLibre 6.21 drappeggia sul terreno solo background, fill, line, raster, hillshade e
 * color-relief (misurato nel codice della libreria, 2026-12-08): lo strato `heatmap` resterebbe a quota zero
 * sotto le montagne. Si usano quindi linee semitrasparenti sovrapposte: dove passano più tracce l'opacità
 * si somma (alone rosso che diventa arancio), con un'anima chiara che si accende solo dove i passaggi sono molti.
 */
export interface TrackLayerIds {
  source: string;
  tracks: readonly [string, string];
  heat: readonly [string, string];
  /** Strato invisibile e largo per toccare le tracce col dito. */
  hit: string;
  /** Tutti, dal basso verso l'alto. */
  all: readonly string[];
}

export function trackLayerIds(prefix: string, source = `${prefix}-activities`): TrackLayerIds {
  const heat = [`${prefix}-heat-glow`, `${prefix}-heat-core`] as const;
  const tracks = [`${prefix}-casing`, `${prefix}-tracks`] as const;
  const hit = `${prefix}-hit`;
  return { source, tracks, heat, hit, all: [...heat, ...tracks, hit] };
}

const CATEGORY_COLOR = ['match', ['get', 'category'], ...CATEGORIES.flatMap((c) => [c.id, c.color]), '#f4f4f4'] as unknown as ExpressionSpecification;

const byZoom = (z8: number, z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.6], ['zoom'], 8, z8, 12, z12, 16, z16, 18, z16 * 1.6];

export function trackSource(data: GeoJSON.FeatureCollection, attribution?: string): GeoJSONSourceSpecification {
  // tolerance più bassa del predefinito (0,375): le tracce sono già semplificate (Strava o Douglas-Peucker a 5 m).
  return { type: 'geojson', data, tolerance: 0.2, ...(attribution ? { attribution } : {}) };
}

export function trackLayers(ids: TrackLayerIds, show: { tracks: boolean; heat: boolean }): LayerSpecification[] {
  const vis = (on: boolean) => ({ visibility: on ? ('visible' as const) : ('none' as const), 'line-cap': 'round' as const, 'line-join': 'round' as const });
  const source = ids.source;
  return [
    {
      id: ids.heat[0],
      type: 'line',
      source,
      layout: vis(show.heat),
      paint: { 'line-color': '#ff3300', 'line-opacity': 0.16, 'line-width': byZoom(3, 5, 12), 'line-blur': byZoom(1.5, 2.5, 6) },
    },
    {
      id: ids.heat[1],
      type: 'line',
      source,
      layout: vis(show.heat),
      paint: { 'line-color': '#ffe27a', 'line-opacity': 0.14, 'line-width': byZoom(0.8, 1.4, 3) },
    },
    {
      id: ids.tracks[0],
      type: 'line',
      source,
      layout: vis(show.tracks),
      paint: { 'line-color': '#12161a', 'line-opacity': 0.55, 'line-width': byZoom(2.4, 3.6, 6.5) },
    },
    {
      id: ids.tracks[1],
      type: 'line',
      source,
      layout: vis(show.tracks),
      paint: { 'line-color': CATEGORY_COLOR, 'line-width': byZoom(1.2, 2, 3.8) },
    },
    {
      id: ids.hit,
      type: 'line',
      source,
      layout: vis(show.tracks || show.heat),
      paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 18 },
    },
  ];
}
