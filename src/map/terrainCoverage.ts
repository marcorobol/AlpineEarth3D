import { HELPER_LAYER } from './credits';
import type { LayerSpecification, Map as MlMap, SourceSpecification } from 'maplibre-gl';

/**
 * Da quale dato pubblico viene il terreno Mapterhorn in un punto. Mapterhorn pubblica le aree
 * coperte da ogni sorgente come tessere vettoriali (`coverage`, campo `source`); qui le teniamo in
 * uno strato invisibile e lo interroghiamo al centro della vista. Nomi e passi da
 * https://download.mapterhorn.com/attribution.json (verificato 2026-12-06).
 */
export const COVERAGE_SOURCE_ID = 'mapterhorn-coverage';
export const COVERAGE_LAYER_ID = 'mapterhorn-coverage-query';

export const coverageSource = (): SourceSpecification => ({
  type: 'vector',
  url: 'https://single-archive-tiles.mapterhorn.com/coverage.json',
});

/** Strato trasparente: serve solo a interrogare le aree (queryRenderedFeatures). */
export const coverageLayer = (): LayerSpecification => ({
  id: COVERAGE_LAYER_ID,
  type: 'fill',
  metadata: HELPER_LAYER,
  source: COVERAGE_SOURCE_ID,
  'source-layer': 'coverage',
  paint: { 'fill-opacity': 0 },
});

export interface DemSourceInfo {
  label: string;
  /** Passo dichiarato dalla sorgente (m). */
  resolutionM: number;
}

/** Sorgenti dell'arco alpino e dintorni; le altre si mostrano con il loro identificativo. */
export const MAPTERHORN_SOURCES: Record<string, DemSourceInfo> = {
  ittrentino: { label: 'LiDAR Provincia di Trento', resolutionM: 5 },
  itbozen: { label: 'DGM Provincia di Bolzano', resolutionM: 2.5 },
  itlombardia: { label: 'DTM Regione Lombardia', resolutionM: 5 },
  itpiemonte: { label: 'DTM Regione Piemonte', resolutionM: 5 },
  itaosta: { label: 'DTM Valle d’Aosta', resolutionM: 2 },
  tinitaly: { label: 'TINITALY (INGV)', resolutionM: 10 },
  swissalti3d: { label: 'swissALTI3D (swisstopo)', resolutionM: 0.5 },
  at1: { label: 'ALS-DGM Austria (BEV)', resolutionM: 1 },
  // attribution.json di Mapterhorn (2026-12-07): "Terrengmodellar (DTM)", Kartverket, 1 m, CC BY 4.0.
  no: { label: 'DTM Norvegia (Kartverket)', resolutionM: 1 },
  at10: { label: 'DEM Austria', resolutionM: 10 },
  atkaernten: { label: 'DGM Carinzia', resolutionM: 1 },
  atsalzburg: { label: 'DGM Salisburgo', resolutionM: 1 },
  debayern: { label: 'DGM1 Baviera', resolutionM: 1 },
  si: { label: 'DMR Slovenia (ARSO)', resolutionM: 1 },
  frrgealti1metro: { label: 'RGE ALTI Francia (IGN)', resolutionM: 1 },
  frrgealti5metro: { label: 'RGE ALTI Francia (IGN)', resolutionM: 5 },
  glo30: { label: 'Copernicus GLO-30', resolutionM: 30 },
};

export function describeSource(id: string): DemSourceInfo | null {
  if (MAPTERHORN_SOURCES[id]) return MAPTERHORN_SOURCES[id];
  if (id.startsWith('frhd')) return { label: 'LiDAR HD Francia (IGN)', resolutionM: 0.5 };
  return null;
}

/**
 * Sorgente più fine tra quelle che coprono il punto (dove si sovrappongono, Mapterhorn usa la
 * più dettagliata; GLO-30 è lo sfondo globale). null se le aree non sono ancora caricate.
 */
export function pickSource(ids: string[]): { id: string; info: DemSourceInfo | null } | null {
  if (!ids.length) return null;
  const ranked = [...new Set(ids)].map((id) => ({ id, info: describeSource(id) }));
  ranked.sort((a, b) => (a.info?.resolutionM ?? 20) - (b.info?.resolutionM ?? 20));
  return ranked[0];
}

export function mapterhornSourceAt(map: MlMap, lng: number, lat: number): { id: string; info: DemSourceInfo | null } | null {
  if (!map.getLayer(COVERAGE_LAYER_ID)) return null;
  const feats = map.queryRenderedFeatures(map.project([lng, lat]), { layers: [COVERAGE_LAYER_ID] });
  return pickSource(feats.map((f) => String(f.properties?.source ?? '')).filter(Boolean));
}
