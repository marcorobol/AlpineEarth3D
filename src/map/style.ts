import type { StyleSpecification, SourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { ImagerySource, TerrainSource } from '../config/sources';

export const TERRAIN_SOURCE_ID = 'dem-terrain';
export const HILLSHADE_SOURCE_ID = 'dem-hillshade';
export const HILLSHADE_LAYER_ID = 'hillshade';

export const imageryLayerId = (id: string): string => `img-${id}`;

export interface StyleOptions {
  terrain: TerrainSource;
  imagery: ImagerySource[];
  /** id delle immagini visibili all'avvio. */
  visibleImagery: string[];
  hillshade: boolean;
}

function demSource(t: TerrainSource): SourceSpecification {
  return {
    type: 'raster-dem',
    tiles: t.tiles,
    tileSize: t.tileSize,
    maxzoom: t.maxzoom,
    encoding: t.encoding,
    attribution: t.attribution,
  };
}

function rasterSource(s: ImagerySource): SourceSpecification {
  return {
    type: 'raster',
    tiles: s.tiles,
    tileSize: s.tileSize,
    maxzoom: s.maxzoom,
    ...(s.minzoom !== undefined ? { minzoom: s.minzoom } : {}),
    ...(s.bounds ? { bounds: s.bounds } : {}),
    attribution: s.attribution,
  };
}

/**
 * Costruisce lo stile. Ordine dei layer: sfondo neutro → fallback (Sentinel-2) →
 * ortofoto TN 2015 → ortofoto BZ (trasparenti fuori provincia) → hillshade.
 * Il terreno usa esagerazione 1 (nessuna esagerazione).
 */
export function buildStyle(o: StyleOptions): StyleSpecification {
  const sources: Record<string, SourceSpecification> = {
    // Due sorgenti separate per terreno e hillshade, come raccomandato da MapLibre.
    [TERRAIN_SOURCE_ID]: demSource(o.terrain),
    [HILLSHADE_SOURCE_ID]: demSource(o.terrain),
  };
  const order = (s: ImagerySource): number => s.drawOrder ?? (s.fallback ? 0 : 2);
  const ordered = [...o.imagery].sort((a, b) => order(a) - order(b));
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#d9d6cf' } },
  ];
  for (const s of ordered) {
    sources[s.id] = rasterSource(s);
    layers.push({
      id: imageryLayerId(s.id),
      type: 'raster',
      source: s.id,
      layout: { visibility: o.visibleImagery.includes(s.id) ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 150 },
    });
  }
  layers.push({
    id: HILLSHADE_LAYER_ID,
    type: 'hillshade',
    source: HILLSHADE_SOURCE_ID,
    layout: { visibility: o.hillshade ? 'visible' : 'none' },
    paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#2b2f36' },
  });
  return {
    version: 8,
    sources,
    layers,
    terrain: { source: TERRAIN_SOURCE_ID, exaggeration: 1 },
    sky: {
      'sky-color': '#9ec3e6',
      'horizon-color': '#e8eef5',
      'fog-color': '#e8eef5',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.9,
      'atmosphere-blend': 0.6,
    },
  };
}
