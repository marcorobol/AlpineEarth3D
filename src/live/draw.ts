/** Una traccia registrata o in diretta sulla mappa: linea con bordo chiaro e punto dell'ultima posizione. */
import type * as maplibregl from 'maplibre-gl';
import { segments, type LivePoint } from './track';

export const trackLayers = (source: string): string[] => [`${source}-casing`, `${source}-line`, `${source}-head`];

export function drawTrack(map: maplibregl.Map, source: string, points: readonly LivePoint[], color: string): void {
  const last = points.at(-1);
  if (!last) return;
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      ...segments(points)
        .filter((s) => s.length > 1)
        .map((coordinates): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [last[2], last[1]] } },
    ],
  };
  const [casing, line, head] = trackLayers(source);
  try {
    const existing = map.getSource(source) as maplibregl.GeoJSONSource | undefined;
    if (existing) existing.setData(data);
    else map.addSource(source, { type: 'geojson', data });
    for (const [id, paint, width] of [[casing, '#ffffff', 7], [line, color, 4]] as const) {
      if (!map.getLayer(id)) map.addLayer({ id, type: 'line', source, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': paint, 'line-width': width } });
    }
    if (!map.getLayer(head)) map.addLayer({ id: head, type: 'circle', source, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
  } catch {
    // Stile non ancora caricato: si ridisegna al giro dopo.
  }
}
