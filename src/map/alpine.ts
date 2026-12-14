import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';

/**
 * Itinerari di alpinismo di Camptocamp.org sulle Alpi e a Lyngen (`activities=mountain_climbing`): archivio PMTiles
 * (src/config/skitourFr.ts, C2C_ALPINE_ARCHIVE) con gli strati `point` e `track`, dal Worker; stesso procedimento e
 * stesse licenze degli itinerari di scialpinismo (src/map/skitours.ts). Si mostra solo ciò che Camptocamp ha: un
 * punto per itinerario e, dove esiste (circa uno su sei), la traccia semplificata. Nessuna geometria è inventata.
 */
export const ALPINE_SOURCE_ID = 'c2c-alpine';
export const ALPINE_HIT_LAYERS = ['c2c-alpine-point', 'c2c-alpine-track'] as const;
export const ALPINE_LAYER_IDS = ['c2c-alpine-track-casing', 'c2c-alpine-track', 'c2c-alpine-point', 'c2c-alpine-name'] as const;

export interface AlpineProps {
  id: number;
  name?: string;
  lang?: string;
  emax?: number;
  dup?: number;
  /** Dislivello delle difficoltà, m. */
  dd?: number;
  ori?: string;
  /** Difficoltà d'insieme, scala francese (F, PD, AD, D, TD, ED, con + e -). */
  global_rating?: string;
  /** Difficoltà in arrampicata libera (scala UIAA/francese, es. "5c"). */
  rock_free_rating?: string;
  rock_required_rating?: string;
  /** Ghiaccio (WI/AI, es. "4"), misto (M, es. "M5"), artificiale (A, es. "A1"). */
  ice_rating?: string;
  mixed_rating?: string;
  aid_rating?: string;
  /** Impegno (I–VI), rischio (X1–X5), equipaggiamento (P1–P4), esposizione in roccia (E1–E6). */
  engagement_rating?: string;
  risk_rating?: string;
  equipment_rating?: string;
  exposition_rock_rating?: string;
  q?: string;
  track?: number;
}

export const alpineSource = (url: string): SourceSpecification => ({
  type: 'vector',
  url: `pmtiles://${url}`,
  attribution:
    '<a href="https://www.camptocamp.org" target="_blank" rel="noopener">Camptocamp.org</a> e autori, itinerari di alpinismo (<a href="https://www.camptocamp.org/articles/106728/it" target="_blank" rel="noopener">CC BY-SA 3.0, ODbL</a>)',
});

/** Colore unico di punti e tracce: marrone scuro, distinto da scialpinismo (arancio), sentieri (rosso, nero) e Strava. La difficoltà sta nella scheda. */
export const ALPINE_COLOR = '#6b3f1d';

export function alpineLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: ALPINE_SOURCE_ID } as const;
  return [
    {
      ...base,
      id: 'c2c-alpine-track-casing',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5.5] },
    },
    {
      ...base,
      id: 'c2c-alpine-track',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ALPINE_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 15, 3.2] },
    },
    {
      ...base,
      id: 'c2c-alpine-point',
      type: 'circle',
      'source-layer': 'point',
      minzoom: 8,
      layout: { visibility },
      paint: {
        'circle-color': ALPINE_COLOR,
        // Piccoli ai livelli bassi (a z10 coprivano le loro stesse tracce), come prima da z13.
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 10, 2.2, 12, 3.6, 13, 5, 15, 6.5],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 10, 0.8, 13, 1.6, 15, 2],
      },
    },
    {
      ...base,
      id: 'c2c-alpine-name',
      type: 'symbol',
      'source-layer': 'point',
      minzoom: 12,
      layout: {
        visibility,
        // Difficoltà d'insieme scritta accanto al nome (es. «Arête W · AD»): i colori per grado confondevano.
        'text-field': ['case', ['has', 'global_rating'], ['concat', ['get', 'name'], ' · ', ['get', 'global_rating']], ['get', 'name']],
        'text-font': ['Noto Sans Italic'],
        'text-size': 11,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-max-width': 12,
        'text-optional': true,
      },
      paint: { 'text-color': '#3a2a4a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
    },
  ];
}

/** Righe brevi della scheda: quota, dislivello, versanti; poi le difficoltà (insieme, roccia, ghiaccio/misto, impegno, rischio). */
export function alpineFacts(p: AlpineProps): string[] {
  const rows: string[] = [];
  const first = [p.emax ? `Quota ${p.emax} m` : '', p.dup ? `D+ ${p.dup} m` : '', p.dd ? `difficoltà su ${p.dd} m` : '', p.ori ? p.ori.split(' ').join(', ') : ''].filter(Boolean);
  if (first.length) rows.push(first.join(' · '));
  const grades = [p.global_rating ?? '', p.rock_free_rating ? `roccia ${p.rock_free_rating}` : '', p.ice_rating ? `ghiaccio ${p.ice_rating}` : '', p.mixed_rating ? `misto ${p.mixed_rating}` : '', p.aid_rating ? `artif. ${p.aid_rating}` : ''].filter(Boolean);
  rows.push(grades.length ? grades.join(' · ') : 'Difficoltà non indicata');
  const commit = [p.engagement_rating ? `impegno ${p.engagement_rating}` : '', p.risk_rating ?? '', p.equipment_rating ?? '', p.exposition_rock_rating ?? ''].filter(Boolean);
  if (commit.length) rows.push(commit.join(' · '));
  if (p.q === 'draft') rows.push('Scheda in bozza su Camptocamp');
  return rows;
}
