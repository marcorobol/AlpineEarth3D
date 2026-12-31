import type { ExpressionSpecification, LayerSpecification, SourceSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import { OSM_TRAILS_REGION } from '../config/osmTrails';

/**
 * Sentieri dal nostro archivio OpenStreetMap (Alpi e Lyngen): difficoltà CAI/SAC, ferrate, numeri di tutti i percorsi
 * (SAT, AVS, CAI) e Alte Vie. Strato `trail` con i campi di scripts/osm/extract_trails.py:
 * hw (highway), sac 1–6, mtb 0–6, ferrata, hk / mtbr (numeri dei percorsi escursionistici / MTB), long (itinerario lungo).
 * Fuori dal confine dell'estratto restano gli strati OpenFreeMap di trails.ts.
 */
export const OSM_TRAILS_SOURCE_ID = 'osm-trails';

/**
 * Mappa dei sentieri (pulsante a tre stati nella colonna a destra: escursionismo, bici, spento): cambia
 * quali sentieri e percorsi si evidenziano e come. Lo scialpinismo è un interruttore a parte (style.ts).
 */
export type Sport = 'hiking' | 'mtb';
export const SPORTS: { id: Sport; label: string }[] = [
  { id: 'hiking', label: 'Sentieri per l’escursionismo (con forestali e impianti a fune)' },
  { id: 'mtb', label: 'Sentieri per la mountain bike (con forestali e impianti a fune)' },
];

/** Aree dell'archivio (Alpi, Lyngen) per l'espressione `within` (filtri degli strati OpenFreeMap). */
export const OSM_TRAILS_POLYGON: GeoJSON.MultiPolygon = { type: 'MultiPolygon', coordinates: OSM_TRAILS_REGION.map((ring) => [ring]) };

export const osmTrailsSource = (url: string): SourceSpecification => ({
  type: 'vector',
  url: `pmtiles://${url}`,
  // ODbL: l'archivio è un database derivato, sotto la stessa licenza (README, "Licenza").
  attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© contributori OpenStreetMap</a> (sentieri, ODbL)',
});

const FOOT = ['path', 'footway', 'steps', 'bridleway', 'via_ferrata', 'other'];
const width = (z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 18, z16 * 2];
/** Larghezza secondo una condizione: MapLibre ammette un solo `interpolate` sullo zoom, quindi il `case` va nei passi. */
export const widthIf = (cond: ExpressionSpecification, yes: [number, number], no: [number, number]): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.5],
  ['zoom'],
  12,
  ['case', cond, yes[0], no[0]],
  16,
  ['case', cond, yes[1], no[1]],
  18,
  ['case', cond, yes[1] * 2, no[1] * 2],
];
const sac: ExpressionSpecification = ['coalesce', ['get', 'sac'], 0];
const isFerrata: ExpressionSpecification = ['==', ['get', 'ferrata'], 1];
/** Sentieri (non forestali né ciclabili) e ogni tratto di un percorso numerato. */
const footOrRoute: ExpressionSpecification = ['any', ['in', ['get', 'hw'], ['literal', FOOT]], ['has', 'hk']];

/**
 * Colori della difficoltà come nelle carte italiane: T1–T2 (E) rosso, T3 (EE) rosso scuro, T4–T6 (EE/EEA alpinistici)
 * nero a puntini; senza difficoltà indicata rosso come T2.
 */
const SAC_COLOR: ExpressionSpecification = ['step', sac, '#e2382f', 3, '#a3161a', 4, '#1b1b1b'];

/**
 * Scala MTB (mtb:scale, 0–6) da un campo numerico o testuale ("2", "2+"); -1 se assente.
 * `field`: `mtb` nel nostro archivio, `mtb_scale` nelle tessere OpenFreeMap.
 */
export const mtbScale = (field: string): ExpressionSpecification => ['to-number', ['slice', ['to-string', ['coalesce', ['get', field], 'x']], 0, 1], -1];

/**
 * Colori della difficoltà MTB come nelle carte per bici: S0 verde, S1 blu, S2 rosso, S3 nero, S4+ viola scuro;
 * senza scala indicata grigio sottile (il sentiero esiste, la ciclabilità non è nota).
 */
export const MTB_COLOR = (scale: ExpressionSpecification): ExpressionSpecification => ['step', scale, '#9aa3ab', 0, '#2e9e3e', 1, '#1f6fd1', 2, '#d8262c', 3, '#111111', 4, '#5b1a7a'];

export function osmTrailLayers(visible: boolean, sport: Sport = 'hiking'): LayerSpecification[] {
  return sport === 'mtb' ? mtbLayers(visible) : hikingLayers(visible);
}

/** Numero del percorso lungo il tracciato, su alone bianco come i segnavia; più percorsi: "601 · 627". */
const refLayout = (field: string, visibility: 'visible' | 'none'): SymbolLayerSpecification['layout'] => ({
    visibility,
    'text-field': ['get', field],
    'text-font': ['Noto Sans Bold'],
    'text-size': 10.5,
    'symbol-placement': 'line',
    'symbol-spacing': 300,
    'text-padding': 1,
    'text-max-angle': 90,
    'text-rotation-alignment': 'viewport',
    'text-pitch-alignment': 'viewport',
});

function mtbLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: OSM_TRAILS_SOURCE_ID, 'source-layer': 'trail', layout: { visibility } } as const;
  const scale = mtbScale('mtb');
  const known: ExpressionSpecification = ['>=', scale, 0];
  // Sentieri e forestali con scala MTB, ogni tratto di itinerario MTB e i sentieri senza scala (in grigio);
  // le forestali senza scala restano quelle OpenFreeMap; niente ferrate né scalinate.
  const rideable: ExpressionSpecification = [
    'all',
    ['!', isFerrata],
    ['!=', ['get', 'hw'], 'steps'],
    ['any', known, ['has', 'mtbr'], ['in', ['get', 'hw'], ['literal', ['path', 'bridleway']]]],
  ];
  return [
    {
      // Itinerari MTB numerati: fascia viola sotto la linea.
      ...base,
      id: 'osm-mtb-route',
      type: 'line',
      minzoom: 9,
      filter: ['has', 'mtbr'],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#a23fd8', 'line-opacity': 0.45, 'line-width': width(3, 8) },
    },
    {
      ...base,
      id: 'osm-mtb-casing',
      type: 'line',
      minzoom: 12,
      filter: ['all', rideable, known],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.5, 'line-width': width(2.2, 5) },
    },
    {
      ...base,
      id: 'osm-mtb',
      type: 'line',
      minzoom: 9,
      filter: rideable,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MTB_COLOR(scale), 'line-opacity': ['case', known, 0.95, 0.7], 'line-width': widthIf(known, [1, 2.6], [0.5, 1.2]) },
    },
    {
      // Nome del sentiero o della sterrata (quello del tratto in OSM), lungo la linea, da vicino. Le vie hanno già il
      // nome dalle strade.
      ...base,
      id: 'osm-mtb-name',
      type: 'symbol',
      minzoom: 13,
      filter: ['all', rideable, ['has', 'name'], ['in', ['get', 'hw'], ['literal', ['path', 'track', 'bridleway', 'cycleway']]]],
      layout: { ...refLayout('name', visibility), 'text-font': ['Noto Sans Italic'], 'text-size': 11, 'symbol-spacing': 350 },
      paint: { 'text-color': '#4a1568', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    },
    {
      ...base,
      id: 'osm-mtb-ref',
      type: 'symbol',
      minzoom: 12,
      filter: ['has', 'mtbr'],
      layout: refLayout('mtbr', visibility),
      paint: { 'text-color': '#6d1f9a', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 },
    },
  ];
}

/** Tratto con `piste:type` che comprende `skitour` (anche "nordic;hike;skitour"). */
const isSkitour: ExpressionSpecification = ['in', 'skitour', ['coalesce', ['get', 'type'], '']];
const pisteType = (t: string): ExpressionSpecification => ['in', t, ['coalesce', ['get', 'type'], '']];
/** Difficoltà delle piste da discesa come sulle cartine degli impianti: verde, blu, rosso, nero (freeride arancio). */
const PISTE_COLOR: ExpressionSpecification = [
  'match',
  ['coalesce', ['get', 'diff'], ''],
  'novice', '#2e9e3e',
  'easy', '#1f6fd1',
  'intermediate', '#d8262c',
  ['advanced', 'expert'], '#111111',
  'freeride', '#e07b12',
  '#1f6fd1',
];

/**
 * Piste dallo strato `piste` dell'archivio (piste:type di OSM), sempre sulla cartina e sulle foto insieme a strade e
 * sentieri, a parte dallo scialpinismo (richiesta dell'utente, 2026-12-31): da discesa (per colore di difficoltà) e da
 * fondo attenuate, per orientarsi e per evitarle in salita. Gli itinerari `skitour` sono in osmSkiRouteLayers. Le relazioni route=ski non si usano: nel
 * Trentino-Alto Adige sono quasi tutte anelli da fondo (misurato 2026-12-09, vedi SOURCES.md).
 */
export const PISTE_LAYER_IDS = ['osm-piste-nordic', 'osm-piste-downhill'] as const;

export function osmPisteLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const piste = { source: OSM_TRAILS_SOURCE_ID, 'source-layer': 'piste', layout: { visibility } } as const;
  return [
    {
      ...piste,
      id: 'osm-piste-nordic',
      type: 'line',
      minzoom: 11,
      filter: ['all', pisteType('nordic'), ['!', isSkitour]],
      paint: { 'line-color': '#3a8fc4', 'line-opacity': 0.5, 'line-width': width(0.6, 1.6), 'line-dasharray': [1.5, 1.5] },
    },
    {
      ...piste,
      id: 'osm-piste-downhill',
      type: 'line',
      minzoom: 10,
      filter: ['all', pisteType('downhill'), ['!', isSkitour]],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': PISTE_COLOR, 'line-opacity': 0.45, 'line-width': width(1, 3) },
    },
  ];
}

/** Itinerari OSM `skitour`, rossi tratteggiati su alone bianco con il nome (interruttore "Itinerari"). */
export function osmSkiRouteLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const piste = { source: OSM_TRAILS_SOURCE_ID, 'source-layer': 'piste', layout: { visibility } } as const;
  return [
    {
      ...piste,
      id: 'osm-skitour-casing',
      type: 'line',
      minzoom: 9,
      filter: isSkitour,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.75, 'line-width': width(3, 6) },
    },
    {
      ...piste,
      id: 'osm-skitour',
      type: 'line',
      minzoom: 9,
      filter: isSkitour,
      paint: { 'line-color': '#c8102e', 'line-width': width(1.4, 3), 'line-dasharray': [2.5, 1.2] },
    },
    {
      ...piste,
      id: 'osm-skitour-name',
      type: 'symbol',
      minzoom: 12,
      filter: ['all', isSkitour, ['has', 'name']],
      layout: { ...refLayout('name', visibility), 'text-font': ['Noto Sans Italic'], 'text-size': 11, 'symbol-spacing': 400 },
      paint: { 'text-color': '#8e0b21', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    },
  ];
}

function hikingLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: OSM_TRAILS_SOURCE_ID, 'source-layer': 'trail', layout: { visibility } } as const;
  return [
    {
      // Alone chiaro: il tratteggio resta leggibile su roccia scura e bosco.
      ...base,
      id: 'osm-trail-casing',
      type: 'line',
      minzoom: 12,
      filter: ['all', footOrRoute, ['!', isFerrata]],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.35, 'line-width': width(1.4, 3.2) },
    },
    {
      ...base,
      id: 'osm-trail',
      type: 'line',
      minzoom: 9,
      filter: ['all', footOrRoute, ['!', isFerrata]],
      paint: {
        'line-color': SAC_COLOR,
        'line-opacity': 0.95,
        'line-width': width(0.5, 1.4),
        // Più fitto per i tratti alpinistici (T4+).
        'line-dasharray': ['step', sac, ['literal', [2, 1.4]], 4, ['literal', [0.8, 1.2]]],
      },
    },
    {
      // Ferrate: nere, più spesse, a trattini corti.
      ...base,
      id: 'osm-ferrata',
      type: 'line',
      minzoom: 11,
      filter: isFerrata,
      paint: { 'line-color': '#111111', 'line-width': width(1.4, 3), 'line-dasharray': [1, 0.7] },
    },
    {
      // Difficoltà (scala SAC) in piccolo lungo il sentiero, come le sigle T1/T2 delle carte escursionistiche.
      ...base,
      id: 'osm-trail-sac',
      type: 'symbol',
      minzoom: 14,
      filter: ['all', footOrRoute, ['!', isFerrata], ['>=', sac, 1]],
      layout: {
        visibility,
        'text-field': ['concat', 'T', ['to-string', sac]],
        'text-font': ['Noto Sans Regular'],
        'text-size': 9.5,
        'symbol-placement': 'line',
        'symbol-spacing': 220,
        'text-padding': 4,
        'text-max-angle': 60,
        'text-rotation-alignment': 'map',
        'text-pitch-alignment': 'viewport',
      },
      paint: { 'text-color': '#5a5a5a', 'text-halo-color': 'rgba(255, 255, 255, 0.75)', 'text-halo-width': 1.4 },
    },
    {
      // Separatore " · " messo da build-trail-tiles.ts.
      ...base,
      id: 'osm-trail-ref',
      type: 'symbol',
      minzoom: 11,
      filter: ['has', 'hk'],
      layout: refLayout('hk', visibility),
      paint: { 'text-color': ['case', isFerrata, '#111111', '#b3261e'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 },
    },
  ];
}
