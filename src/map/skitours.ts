import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';

/**
 * Itinerari di scialpinismo di Camptocamp.org: copia statica (scripts/c2c/fetch_skitours.py) in
 * public/routes/c2c-skitours.geojson. Contenuto collaborativo: testo CC BY-SA 3.0, coordinate CC BY-SA 3.0 e ODbL
 * (pagina ufficiale delle licenze, SOURCES.md). Un punto per itinerario (punto scelto dagli autori, non per forza la
 * partenza né la cima) e, per circa un sesto, la traccia semplificata a ~10 m. Si caricano solo in modalità
 * Scialpinismo.
 */
export const SKITOURS_SOURCE_ID = 'c2c-skitours';
export const SKITOURS_FILE = 'routes/c2c-skitours.geojson';
export const SKITOUR_HIT_LAYERS = ['c2c-skitour-point', 'c2c-skitour-track'] as const;

export interface SkitourProps {
  id: number;
  name?: string;
  lang?: string;
  /** Quota massima, m. */
  emax?: number;
  /** Dislivello in salita, m. */
  dup?: number;
  /** Esposizioni separate da spazi, es. "N NE". */
  ori?: string;
  /** Difficoltà di sci, scala Toponeige (1.1–5.6). */
  ski?: string;
  /** Scala Labande (S1–S7). */
  lab?: string;
  /** Esposizione al pericolo in caso di caduta (E1–E4). */
  exp?: string;
  q?: string;
  track?: number;
}

export const skitoursSource = (url: string): SourceSpecification => ({
  type: 'geojson',
  data: url,
  attribution:
    '<a href="https://www.camptocamp.org" target="_blank" rel="noopener">Camptocamp.org</a> e autori, itinerari di scialpinismo (<a href="https://www.camptocamp.org/articles/106728/it" target="_blank" rel="noopener">CC BY-SA 3.0, ODbL</a>)',
});

/** Classe Toponeige (1–5) dalla difficoltà "3.2"; 0 se assente. */
export const skiClass: ExpressionSpecification = ['to-number', ['slice', ['coalesce', ['get', 'ski'], '0'], 0, 1], 0];
/** Colori della difficoltà come le piste: 1 verde, 2 blu, 3 rosso, 4 nero, 5 viola; senza grigio chiaro. */
export const SKI_COLOR: ExpressionSpecification = ['step', skiClass, '#c9ced4', 1, '#2e9e3e', 2, '#1f6fd1', 3, '#d8262c', 4, '#111111', 5, '#7a2a9e'];
const isLine: ExpressionSpecification = ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]];

export function skitourLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: SKITOURS_SOURCE_ID, layout: { visibility } } as const;
  return [
    {
      ...base,
      id: 'c2c-skitour-track-casing',
      type: 'line',
      minzoom: 10,
      filter: isLine,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5.5] },
    },
    {
      ...base,
      id: 'c2c-skitour-track',
      type: 'line',
      minzoom: 10,
      filter: isLine,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#e0571b', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3] },
    },
    {
      ...base,
      id: 'c2c-skitour-point',
      type: 'circle',
      minzoom: 8,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': SKI_COLOR,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3, 13, 6.5],
        'circle-stroke-color': ['case', ['==', ['get', 'track'], 1], '#e0571b', '#ffffff'],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 13, 2],
      },
    },
    {
      ...base,
      id: 'c2c-skitour-name',
      type: 'symbol',
      minzoom: 11.5,
      filter: ['==', ['geometry-type'], 'Point'],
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
      paint: { 'text-color': '#7a2a00', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
    },
  ];
}

/** Righe della scheda di un itinerario (testo semplice, per il popup e per i test). */
export function skitourFacts(p: SkitourProps): string[] {
  const rows: string[] = [];
  const numbers = [p.emax ? `quota max ${p.emax} m` : '', p.dup ? `dislivello ${p.dup} m` : ''].filter(Boolean);
  if (numbers.length) rows.push(numbers.join(' · '));
  const grades = [p.ski ? `sci ${p.ski} (Toponeige)` : '', p.lab ? `${p.lab} (Labande)` : '', p.exp ?? ''].filter(Boolean);
  if (grades.length) rows.push(`Difficoltà: ${grades.join(' · ')}`);
  else rows.push('Difficoltà non indicata');
  if (p.ori) rows.push(`Esposizione: ${p.ori.split(' ').join(', ')}`);
  if (p.q === 'draft') rows.push('Scheda in bozza su Camptocamp');
  return rows;
}

export const skitourUrl = (id: number): string => `https://www.camptocamp.org/routes/${id}/it`;
export const skitourAuthorsUrl = (id: number): string => `https://www.camptocamp.org/routes/history/${id}/it`;
