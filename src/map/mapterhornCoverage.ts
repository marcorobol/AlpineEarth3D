import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { groundPixelM } from '../lib/mercator';

/**
 * Fonti di Mapterhorn al centro della vista, per scrivere il passo reale nella barra informativa.
 * Verificato 2026-12-06: la pagina https://mapterhorn.com/coverage usa le tessere vettoriali
 * `coverage.json` (layer `coverage`, proprietà `source`, z0–14) e prende la risoluzione di ogni
 * fonte da `attribution.json`; entrambi con CORS aperto.
 */
export const MT_COVERAGE_SOURCE_ID = 'mt-coverage';
export const MT_COVERAGE_LAYER_ID = 'mt-coverage-query';
const COVERAGE_TILEJSON = 'https://single-archive-tiles.mapterhorn.com/coverage.json';
const ATTRIBUTION_URL = 'https://download.mapterhorn.com/attribution.json';

export const coverageSource = (): SourceSpecification => ({ type: 'vector', url: COVERAGE_TILEJSON });

/** Riempimento invisibile ma interrogabile (queryRenderedFeatures), come label-anchor per i nomi. */
export const coverageLayer = (): LayerSpecification => ({
  id: MT_COVERAGE_LAYER_ID,
  type: 'fill',
  source: MT_COVERAGE_SOURCE_ID,
  'source-layer': 'coverage',
  paint: { 'fill-opacity': 0 },
});

export interface MtSource {
  source: string;
  name: string;
  resolution: number;
}

let catalog: Promise<Map<string, MtSource>> | null = null;

/** Catalogo delle fonti (una richiesta, ~95 KB); in caso di errore si riprova alla volta successiva. */
export function mapterhornSources(): Promise<Map<string, MtSource>> {
  catalog ??= fetch(ATTRIBUTION_URL)
    .then((r) => (r.ok ? (r.json() as Promise<MtSource[]>) : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((list) => new Map(list.map((s) => [s.source, { source: s.source, name: s.name, resolution: Number(s.resolution) }])))
    .catch((e) => {
      catalog = null;
      throw e;
    });
  return catalog;
}

/**
 * Fonte più fine tra quelle che coprono il punto. IPOTESI: dove le coperture si sovrappongono
 * Mapterhorn usa la più dettagliata (coerente con lo zoom massimo che offre in regione).
 */
export function finestSource(ids: string[], cat: Map<string, MtSource>): MtSource | null {
  let best: MtSource | null = null;
  for (const id of ids) {
    const s = cat.get(id);
    if (s && Number.isFinite(s.resolution) && (!best || s.resolution < best.resolution)) best = s;
  }
  return best;
}

/** Passo effettivo: il più grossolano tra la fonte e il pixel della tessera caricata (z, lato px). */
export function effectiveStepM(sourceM: number, tileZoom: number | null, tileSize: number, lat: number): number {
  return tileZoom === null ? sourceM : Math.max(sourceM, groundPixelM(tileZoom, tileSize, lat));
}
