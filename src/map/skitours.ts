import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';

/**
 * Itinerari di scialpinismo di Camptocamp.org sulle Alpi e a Lyngen: archivio PMTiles (src/config/skitourFr.ts,
 * C2C_SKITOURS_ARCHIVE) con gli strati `point` e `track`, dal Worker. Contenuto collaborativo: testo CC BY-SA 3.0, coordinate CC BY-SA 3.0 e ODbL
 * (pagina ufficiale delle licenze, SOURCES.md). Un punto per itinerario (punto scelto dagli autori, non per forza la
 * partenza né la cima) e, per circa un sesto, la traccia semplificata a ~10 m. Si caricano solo in modalità
 * Scialpinismo.
 */
/** Arancio di punti e tracce dello scialpinismo Camptocamp. */
export const SKITOUR_COLOR = '#e0571b';
export const SKITOURS_SOURCE_ID = 'c2c-skitours';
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
  type: 'vector',
  url: `pmtiles://${url}`,
  attribution:
    '<a href="https://www.camptocamp.org" target="_blank" rel="noopener">Camptocamp.org</a> e autori, itinerari di scialpinismo (<a href="https://www.camptocamp.org/articles/106728/it" target="_blank" rel="noopener">CC BY-SA 3.0, ODbL</a>)',
});

/** Classe Toponeige (1–5) dalla difficoltà "3.2"; 0 se assente. */
export const skiClass: ExpressionSpecification = ['to-number', ['slice', ['coalesce', ['get', 'ski'], '0'], 0, 1], 0];
/** Colori della difficoltà come le piste: 1 verde, 2 blu, 3 rosso, 4 nero, 5 viola; senza grigio chiaro. */
export const SKI_COLORS = ['#c9ced4', '#2e9e3e', '#1f6fd1', '#d8262c', '#111111', '#7a2a9e'] as const;
export const SKI_COLOR: ExpressionSpecification = ['step', skiClass, SKI_COLORS[0], 1, SKI_COLORS[1], 2, SKI_COLORS[2], 3, SKI_COLORS[3], 4, SKI_COLORS[4], 5, SKI_COLORS[5]];
/** Stessa classificazione dei punti sulla mappa, anche per la scheda. */
export function skiGradeColor(grade: string): string {
  const first = Number(grade.slice(0, 1));
  return SKI_COLORS[Math.min(5, Math.max(0, Number.isFinite(first) ? first : 0))];
}
export function skitourLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: SKITOURS_SOURCE_ID, layout: { visibility } } as const;
  return [
    {
      ...base,
      id: 'c2c-skitour-track-casing',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5.5] },
    },
    {
      ...base,
      id: 'c2c-skitour-track',
      type: 'line',
      'source-layer': 'track',
      minzoom: 10,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': SKITOUR_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3] },
    },
    {
      ...base,
      id: 'c2c-skitour-point',
      type: 'circle',
      'source-layer': 'point',
      minzoom: 8,
      paint: {
        // Un solo colore per attività (arancio come le tracce); la difficoltà sta nella scheda.
        'circle-color': SKITOUR_COLOR,
        // Piccoli ai livelli bassi (a z10 coprivano le loro stesse tracce), come prima da z13.
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 10, 2.2, 12, 3.6, 13, 5, 15, 6.5],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 10, 0.8, 13, 1.6, 15, 2],
      },
    },
    {
      ...base,
      id: 'c2c-skitour-name',
      type: 'symbol',
      'source-layer': 'point',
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
      paint: { 'text-color': '#7a2a00', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
    },
  ];
}

/**
 * Righe della scheda di un itinerario, brevi (la scheda non deve coprire la mappa): quota massima, dislivello in
 * salita (D+) e versanti; poi difficoltà di sci (Toponeige), Labande ed esposizione al pericolo (E1–E4).
 */
export function skitourFacts(p: SkitourProps): string[] {
  const rows: string[] = [];
  const first = [p.emax ? `Quota ${p.emax} m` : '', p.dup ? `D+ ${p.dup} m` : '', p.ori ? p.ori.split(' ').join(', ') : ''].filter(Boolean);
  if (first.length) rows.push(first.join(' · '));
  const grades = [p.ski ? `Sci ${p.ski}` : '', p.lab ?? '', p.exp ?? ''].filter(Boolean);
  rows.push(grades.length ? grades.join(' · ') : 'Difficoltà non indicata');
  if (p.q === 'draft') rows.push('Scheda in bozza su Camptocamp');
  return rows;
}

export const skitourUrl = (id: number): string => `https://www.camptocamp.org/routes/${id}/it`;
export const skitourAuthorsUrl = (id: number): string => `https://www.camptocamp.org/routes/history/${id}/it`;
