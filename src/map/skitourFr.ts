import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { SKI_COLOR } from './skitours';

/**
 * Tracce dei topo di scialpinismo di skitour.fr (src/config/skitourFr.ts): archivio PMTiles con gli strati `track`
 * (linee semplificate a ~5 m, da z9) e `start` (primo punto della traccia). Dati collaborativi CC BY-SA 4.0 di
 * skitour.fr e autori; le condizioni dell'API chiedono il link alla risorsa e l'autore (scheda in skitourCard.ts).
 * Solo con l'interruttore dello scialpinismo, come la copia Camptocamp.
 */
export const SKITOUR_FR_SOURCE_ID = 'skitour-fr';
export const SKITOUR_FR_HIT_LAYERS = ['skitour-fr-start', 'skitour-fr-track'] as const;
/** Colore delle tracce skitour.fr, distinto dall'arancione di Camptocamp. */
export const SKITOUR_FR_COLOR = '#0a7fa3';

export interface SkitourFrProps {
  id: number;
  name?: string;
  author?: string;
  massif?: string;
  /** Dislivello, m (testo dall'API). */
  dup?: string;
  /** Difficoltà di sci, scala Toponeige (1.1–5.6). */
  ski?: string;
  /** Esposizione al pericolo 1–4 (come E1–E4). */
  expo?: string;
  /** Difficoltà alpinistica d'insieme (R, F, PD, AD, D, ...). */
  diff?: string;
  /** Orientamento principale, es. "NE". */
  ori?: string;
}

export const LICENSE_CC_BY_SA_4 = 'https://creativecommons.org/licenses/by-sa/4.0/deed.it';

export const skitourFrSource = (url: string): SourceSpecification => ({
  type: 'vector',
  url: `pmtiles://${url}`,
  // CC BY-SA 4.0: l'archivio è un adattamento (tracce semplificate), sotto la stessa licenza (README, "Licenza").
  attribution: `<a href="https://skitour.fr" target="_blank" rel="noopener">skitour.fr</a> e autori, topo di scialpinismo (<a href="${LICENSE_CC_BY_SA_4}" target="_blank" rel="noopener">CC BY-SA 4.0</a>, tracce semplificate)`,
});

export function skitourFrLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: SKITOUR_FR_SOURCE_ID } as const;
  return [
    {
      ...base,
      id: 'skitour-fr-track-casing',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5.5] },
    },
    {
      ...base,
      id: 'skitour-fr-track',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': SKITOUR_FR_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3] },
    },
    {
      ...base,
      id: 'skitour-fr-start',
      type: 'circle',
      'source-layer': 'start',
      minzoom: 7,
      layout: { visibility },
      paint: {
        'circle-color': SKI_COLOR,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 2.5, 13, 6],
        'circle-stroke-color': SKITOUR_FR_COLOR,
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 13, 2],
      },
    },
    {
      ...base,
      id: 'skitour-fr-name',
      type: 'symbol',
      'source-layer': 'start',
      minzoom: 11.5,
      layout: {
        visibility,
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Italic'],
        'text-size': 11,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-max-width': 12,
        'text-optional': true,
      },
      paint: { 'text-color': '#05475c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
    },
  ];
}

/** Righe della scheda di un topo skitour.fr (testo semplice). */
export function skitourFrFacts(p: SkitourFrProps): string[] {
  // Brevi come quelle di Camptocamp (skitourFacts): massiccio, D+ e versante; sci, E1–E4, difficoltà alpinistica.
  const rows: string[] = [];
  const first = [p.massif ?? '', p.dup && Number(p.dup) > 0 ? `D+ ${p.dup} m` : '', p.ori ?? ''].filter(Boolean);
  if (first.length) rows.push(first.join(' · '));
  const grades = [p.ski ? `Sci ${p.ski}` : '', p.expo ? `E${p.expo}` : '', p.diff ? `alp. ${p.diff}` : ''].filter(Boolean);
  rows.push(grades.length ? grades.join(' · ') : 'Difficoltà non indicata');
  return rows;
}

export const skitourFrUrl = (id: number): string => `https://skitour.fr/topos/${id}`;
