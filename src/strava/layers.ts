import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import { trackLayerIds, trackLayers, trackSource } from '../activities/layers';

/** Strati delle attività lette dall'API Strava: stessi strati delle tracce importate (src/activities/layers.ts). */
export const STRAVA_IDS = trackLayerIds('strava');
export const STRAVA_SOURCE_ID = STRAVA_IDS.source;
export const STRAVA_TRACK_LAYER_IDS = STRAVA_IDS.tracks;
export const STRAVA_HEAT_LAYER_IDS = STRAVA_IDS.heat;
export const STRAVA_HIT_LAYER_ID = STRAVA_IDS.hit;
export const STRAVA_LAYER_IDS: readonly string[] = STRAVA_IDS.all;
export const STRAVA_ATTRIBUTION = '<a href="https://www.strava.com/" target="_blank" rel="noopener">Powered by Strava</a>';

export function stravaSource(data: GeoJSON.FeatureCollection): GeoJSONSourceSpecification {
  return trackSource(data, STRAVA_ATTRIBUTION);
}

export function stravaLayers(show: { tracks: boolean; heat: boolean }): LayerSpecification[] {
  return trackLayers(STRAVA_IDS, show);
}
