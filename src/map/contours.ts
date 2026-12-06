import mlcontour from 'maplibre-contour';
import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { MAPTERHORN } from '../config/sources';

export const CONTOURS_SOURCE_ID = 'contours';
export const CONTOUR_LAYER_IDS = ['contour-line', 'contour-label'] as const;

/**
 * Equidistanza [normale, direttrice] in metri per zoom (vale anche per gli zoom superiori senza voce).
 * Minimo 20 m per scelta (2026-12-06): più fitte sarebbero un'interpolazione del DEM a 2,5–5 m.
 */
export const CONTOUR_THRESHOLDS: Record<number, [number, number]> = {
  9: [200, 1000],
  11: [100, 500],
  13: [50, 250],
  14: [20, 100],
};

/**
 * Registra in MapLibre i protocolli di maplibre-contour e restituisce l'URL delle tessere vettoriali
 * delle curve, calcolate nel browser (worker) dalle tessere Mapterhorn: più lisce del LiDAR 0,5 m,
 * che darebbe curve frastagliate da ogni masso, e disponibili ovunque. `sparse` ricade sulla tessera
 * genitore dove Mapterhorn risponde 404 (es. lago di Garda a z15).
 */
export function setupContours(maplibre: Parameters<InstanceType<typeof mlcontour.DemSource>['setupMaplibre']>[0]): string {
  const dem = new mlcontour.DemSource({
    url: MAPTERHORN.tiles[0],
    encoding: 'terrarium',
    maxzoom: MAPTERHORN.maxzoom,
    minzoom: 5,
    sparse: true,
    worker: true,
    cacheSize: 100,
  });
  dem.setupMaplibre(maplibre);
  return dem.contourProtocolUrl({
    thresholds: CONTOUR_THRESHOLDS,
    contourLayer: 'contours',
    elevationKey: 'ele',
    levelKey: 'level',
    // Tessere DEM da 512 px: un livello di sovra-zoom dimezza le richieste ai vicini.
    overzoom: 1,
  });
}

export const contourSource = (tilesUrl: string): SourceSpecification => ({
  type: 'vector',
  tiles: [tilesUrl],
  minzoom: 9,
  maxzoom: 15,
});

/** Curve tenui sopra le foto, direttrici più marcate con la quota lungo la linea. */
export function contourLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  return [
    {
      id: 'contour-line',
      type: 'line',
      source: CONTOURS_SOURCE_ID,
      'source-layer': 'contours',
      minzoom: 10,
      layout: { visibility, 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'level'], 1, 'rgba(255, 244, 222, 0.78)', 'rgba(255, 244, 222, 0.42)'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'level'], 1, 0.9, 0.5], 16, ['match', ['get', 'level'], 1, 1.6, 0.9]],
      },
    },
    {
      id: 'contour-label',
      type: 'symbol',
      source: CONTOURS_SOURCE_ID,
      'source-layer': 'contours',
      minzoom: 12,
      filter: ['>', ['get', 'level'], 0],
      layout: {
        visibility,
        'symbol-placement': 'line',
        // Dritte verso lo schermo e orizzontali come i nomi delle località: stese sul terreno (default
        // per le linee) con la vista inclinata diventano illeggibili.
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-field': ['concat', ['number-format', ['get', 'ele'], { locale: 'it-IT' }], ' m'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 10.5,
        'symbol-spacing': 320,
        'text-padding': 4,
      },
      paint: { 'text-color': '#fff4de', 'text-halo-color': 'rgba(20, 26, 32, 0.8)', 'text-halo-width': 1.2 },
    },
  ];
}
