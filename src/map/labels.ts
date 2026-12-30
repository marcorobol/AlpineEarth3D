import { HELPER_LAYER } from './credits';
import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { LABELS } from '../config/sources';

export const LABELS_SOURCE_ID = 'labels';
/** Livelli delle etichette, dal basso verso l'alto (le cime per ultime: hanno la priorità nelle collisioni). */
export const LABEL_LAYER_IDS = ['label-water', 'label-river', 'label-road', 'label-country', 'label-place-minor', 'label-place', 'hut-dot', 'hut-name', 'ridge-name', 'label-peak'] as const;
/** Rifugi e bivacchi (poi di OpenFreeMap): cerchio arancione e nome, con i nomi; colori propri anche sulle foto. */
export const HUT_LAYER_IDS: readonly string[] = ['hut-dot', 'hut-name'];

/**
 * Nomi delle creste (OSM `natural=arete` e `natural=ridge` con nome, estratto Geofabrik delle Alpi: scripts/osm/extract_ridges.py).
 * GeoJSON piccolo (~1 MB); senza URL la sorgente è vuota e lo strato non disegna nulla.
 */
export const RIDGES_SOURCE_ID = 'ridges';
export const ridgeSource = (url?: string): SourceSpecification => ({
  type: 'geojson',
  data: url ?? { type: 'FeatureCollection', features: [] },
  attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> (creste)',
});

export const labelSource = (): SourceSpecification => ({ type: 'vector', url: LABELS.tilejson });

/** Nome italiano se presente, altrimenti quello locale. */
const MAIN: ExpressionSpecification = ['coalesce', ['get', 'name:it'], ['get', 'name']];

/**
 * Secondo nome, nella lingua del posto, o vuoto. Il tedesco se fa parte del nome locale ("Sterzing - Vipiteno") e, per
 * le cime (`peak`), anche quando non ne fa parte (in Alto Adige diverse hanno il nome locale solo italiano o ladino);
 * altrimenti il nome locale, se è un altro da quello italiano ("Wien" sotto "Vienna").
 */
const second = (peak: boolean): ExpressionSpecification => [
  'case',
  ['all', ['has', 'name:de'], ['!=', ['get', 'name:de'], MAIN], peak ? true : ['in', ['get', 'name:de'], ['get', 'name']]],
  ['get', 'name:de'],
  ['all', ['has', 'name:it'], ['has', 'name'], ['!', ['in', ['get', 'name:it'], ['get', 'name']]]],
  ['get', 'name'],
  '',
];

/** Italiano e, sotto, il nome in lingua originale quando è diverso. */
const NAME: ExpressionSpecification = ['concat', MAIN, ['case', ['==', second(false), ''], '', ['concat', '\n', second(false)]]];

/**
 * Da lontano pochi nomi (segnalato il 2026-12-30, a zoom 9–11 coprivano la mappa): solo le cime principali della
 * propria cella (`rank` di OpenMapTiles) e, fra i luoghi, prima le città, poi le cittadine, i paesi da zoom 9.
 */
const peakFilter = (maxRank: number | null): ExpressionSpecification => [
  'all',
  ['has', 'name'],
  ['in', ['get', 'class'], ['literal', ['peak', 'volcano', 'saddle']]],
  ...(maxRank === null ? [] : [['<=', ['coalesce', ['get', 'rank'], 1], maxRank] as ExpressionSpecification]),
];
const countryFilter = (maxRank: number): ExpressionSpecification => ['all', ['==', ['get', 'class'], 'country'], ['<=', ['coalesce', ['get', 'rank'], 9], maxRank]];
const placeFilter = (classes: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', classes]];
const placeSize = (city: number, town: number, village: number): ExpressionSpecification => ['match', ['get', 'class'], 'city', city, 'town', town, village];
/** Distanza minima attorno a ogni nome (px): da lontano più larga, così se ne vedono di meno. */
const spread = (far: number, mid: number): ExpressionSpecification => ['step', ['zoom'], far, 11, mid, 13, 2];

const REGULAR = ['Noto Sans Regular'];
const BOLD = ['Noto Sans Bold'];
const ITALIC = ['Noto Sans Italic'];

// Testo chiaro con alone scuro: leggibile sopra le ortofoto, in estate e sulla neve.
const HALO = { 'text-halo-color': 'rgba(20, 26, 32, 0.85)', 'text-halo-width': 1.4, 'text-halo-blur': 0.4 } as const;

/**
 * Etichette OpenFreeMap (schema OpenMapTiles). Sono simboli in coordinate schermo: con il terreno 3D
 * MapLibre li posa alla quota del suolo e restano dritti anche con la vista molto inclinata.
 */
export function labelLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  return [
    // Sempre attivo e trasparente: tiene caricate le tessere anche a etichette spente, perché il
    // titolo in alto ricava da lì la località al centro della vista.
    {
      id: 'label-anchor',
      type: 'circle',
      metadata: HELPER_LAYER,
      source: LABELS_SOURCE_ID,
      'source-layer': 'place',
      paint: { 'circle-radius': 0, 'circle-opacity': 0, 'circle-stroke-width': 0 },
    },
    {
      id: 'label-water',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'water_name',
      minzoom: 11,
      filter: ['has', 'name'],
      layout: {
        visibility,
        'text-field': NAME,
        'text-font': ITALIC,
        'text-size': 12,
        'text-max-width': 8,
      },
      paint: { 'text-color': '#cfe6ff', ...HALO },
    },
    {
      id: 'label-river',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'waterway',
      minzoom: 12,
      filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', ['river', 'stream']]]],
      // Lungo il corso d'acqua ma dritto verso chi guarda: posato sul suolo diventava illeggibile guardando
      // il versante di taglio (segnalato 2026-12-08). Stessa scelta dei nomi delle strade.
      layout: { visibility, 'text-field': NAME, 'text-font': ITALIC, 'text-size': 11.5, 'symbol-placement': 'line', 'text-pitch-alignment': 'viewport', 'text-letter-spacing': 0.06 },
      paint: { 'text-color': '#cfe6ff', ...HALO },
    },
    {
      id: 'label-road',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'track', 'path']]]],
      layout: {
        visibility,
        'text-field': NAME,
        'text-font': REGULAR,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 17, 13],
        'symbol-placement': 'line',
        'text-rotation-alignment': 'map',
        'text-pitch-alignment': 'viewport',
        'text-letter-spacing': 0.04,
      },
      paint: { 'text-color': '#f4f1e8', ...HALO, 'text-halo-width': 1.2 },
    },
    {
      // Da molto lontano: i nomi degli stati, in maiuscolo come nelle carte.
      id: 'label-country',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'place',
      maxzoom: 7,
      // I microstati (rank alto in OpenMapTiles) solo da vicino: coprivano i nomi grandi.
      filter: ['step', ['zoom'], countryFilter(3), 5, countryFilter(5), 6, countryFilter(9)],
      layout: {
        visibility,
        'text-field': MAIN,
        'text-font': BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 17],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
        'text-max-width': 8,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 9],
      },
      paint: { 'text-color': '#ffffff', ...HALO },
    },
    {
      id: 'label-place-minor',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'place',
      minzoom: 12,
      filter: ['in', ['get', 'class'], ['literal', ['hamlet', 'isolated_dwelling', 'locality', 'neighbourhood', 'suburb']]],
      layout: { visibility, 'text-field': NAME, 'text-font': REGULAR, 'text-size': 11.5, 'text-max-width': 8 },
      paint: { 'text-color': '#ffffff', ...HALO },
    },
    {
      id: 'label-place',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'place',
      minzoom: 7,
      filter: ['step', ['zoom'], placeFilter(['city']), 8, placeFilter(['city', 'town']), 9, placeFilter(['city', 'town', 'village'])],
      layout: {
        visibility,
        // Il doppio nome da zoom 11: da lontano occupava quattro righe.
        'text-field': ['step', ['zoom'], MAIN, 11, NAME],
        'text-font': BOLD,
        'text-size': ['step', ['zoom'], placeSize(15, 13, 11), 12, placeSize(17, 15, 13)],
        'text-padding': spread(14, 7),
        'text-max-width': 8,
        'symbol-sort-key': ['match', ['get', 'class'], 'city', 0, 'town', 1, 2],
      },
      paint: { 'text-color': '#ffffff', ...HALO },
    },
    {
      id: 'hut-dot',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'poi',
      minzoom: 10,
      filter: ['in', ['get', 'subclass'], ['literal', ['alpine_hut', 'wilderness_hut']]],
      layout: {
        visibility,
        'icon-image': 'hut-icon',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 1],
        'icon-allow-overlap': true,
      },
    },
    {
      id: 'hut-name',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'poi',
      minzoom: 11.5,
      filter: ['all', ['has', 'name'], ['in', ['get', 'subclass'], ['literal', ['alpine_hut', 'wilderness_hut']]]],
      layout: {
        visibility,
        'text-field': NAME,
        'text-font': REGULAR,
        'text-size': 11.5,
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.7,
        'text-max-width': 8,
      },
      paint: { 'text-color': '#b34d00', 'text-halo-color': 'rgba(255, 255, 255, 0.9)', 'text-halo-width': 1.6 },
    },
    {
      id: 'ridge-name',
      type: 'symbol',
      source: RIDGES_SOURCE_ID,
      minzoom: 11,
      layout: {
        visibility,
        // Il nome corre lungo la cresta (con il terreno 3D segue la quota del suolo).
        'symbol-placement': 'line',
        // Dritto sullo schermo: con 'map' (default per le linee) il testo giace sul suolo e di profilo sparisce.
        'text-pitch-alignment': 'viewport',
        'text-field': ['coalesce', ['get', 'name:it'], ['get', 'name']],
        'text-font': ITALIC,
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11.5, 15, 15],
        'text-letter-spacing': 0.06,
        'symbol-spacing': 400,
        'text-max-angle': 75,
        'text-padding': 2,
      },
      paint: { 'text-color': '#f0e6c8', ...HALO },
    },
    {
      id: 'label-peak',
      type: 'symbol',
      source: LABELS_SOURCE_ID,
      'source-layer': 'mountain_peak',
      minzoom: 9,
      filter: ['step', ['zoom'], peakFilter(2), 11, peakFilter(3), 12, peakFilter(null)],
      layout: {
        visibility,
        // Il triangolo è un'icona posata sulla vetta; nome, seconda lingua e quota su righe centrate sotto (o sopra).
        'icon-image': ['match', ['get', 'class'], 'saddle', '', 'peak-icon'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 1],
        // Da lontano solo il nome; seconda lingua e quota da zoom 11.
        'text-field': [
          'step',
          ['zoom'],
          MAIN,
          11,
          [
            'format',
            MAIN, { 'text-font': ['literal', BOLD] },
            ['case', ['==', second(true), ''], '', ['concat', '\n', second(true)]], { 'font-scale': 0.88, 'text-font': ['literal', REGULAR] },
            ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], ''], { 'font-scale': 0.82, 'text-font': ['literal', REGULAR] },
          ],
        ],
        'text-font': BOLD,
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 11, 13, 12.5],
        'text-padding': spread(9, 5),
        // Sotto il triangolo se c'è posto, altrimenti sopra: nelle viste radenti le cime lontane si affollano vicino
        // all'orizzonte e con una sola posizione quasi tutte perdevano la collisione.
        'text-variable-anchor': ['top', 'bottom'],
        'text-radial-offset': 0.55,
        'text-max-width': 9,
        // Le più alte vincono le collisioni. Il rank di OpenMapTiles vale solo dentro la propria cella:
        // misurato 2026-12-08 da Piz Boè verso sud (pitch 85°) Punta Penia (rank 1) perdeva contro il Gran Vernel.
        // Con quota e posizioni alternative: 44 → 63 nomi, cime oltre 3000 m da 3 a 10.
        'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'ele'], 0]],
      },
      paint: { 'text-color': '#fff6e0', ...HALO },
    },
  ];
}
