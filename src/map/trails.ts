import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { LABELS_SOURCE_ID } from './labels';
import { MTB_COLOR, mtbScale, widthIf, type Sport } from './osmTrails';

/**
 * Strade, forestali, sentieri e impianti a fune dalle stesse tessere OpenFreeMap dei nomi (schema OpenMapTiles,
 * livelli `transportation` e `transportation_name`). Nessuna fonte nuova. Con il terreno 3D MapLibre posa le linee
 * sul suolo.
 *
 * Contenuto verificato il 2026-12-08 su 9 tessere z14 tra Canazei e il Pordoi: classi di strada, `track`, `path`
 * (sottoclassi path, footway, steps, cycleway), `aerialway`, `mtb_scale` su circa metà dei sentieri, e reti di
 * percorsi escursionistici nei campi `route_N_*` (lwn: numeri SAT/AVS, rwn: Alte Vie, nwn: Sentiero Italia,
 * iwn: Via Alpina). Mancano difficoltà escursionistica (sac_scale), ferrate e piste da sci.
 */
export const TRAIL_LAYER_IDS = ['trail-route', 'road-minor-casing', 'road-minor', 'road-track-casing', 'road-track', 'trail-path-casing', 'trail-path', 'road-major-casing', 'road-major', 'road-aerialway', 'trail-ref'] as const;

/** Campi route_1…route_N delle tessere: i primi 8 bastano (raramente un tratto è in più percorsi). */
const ROUTE_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Reti escursionistiche OSM: locale, regionale, nazionale, internazionale. */
const WALKING = ['lwn', 'rwn', 'nwn', 'iwn'];
/** Itinerari lunghi (Alte Vie, Sentiero Italia, Via Alpina): evidenziati sotto la linea del sentiero. */
const LONG_DISTANCE = ['rwn', 'nwn', 'iwn'];

const inNetwork = (i: number, nets: string[]): ExpressionSpecification => ['in', ['coalesce', ['get', `route_${i}_network`], ''], ['literal', nets]];

/** Numero del primo percorso escursionistico del tratto (es. "602", "AV2"), altrimenti vuoto. */
const WALK_REF: ExpressionSpecification = [
  'case',
  ...ROUTE_SLOTS.flatMap((i) => [['all', inNetwork(i, WALKING), ['has', `route_${i}_ref`]], ['get', `route_${i}_ref`]]),
  '',
] as unknown as ExpressionSpecification;

const classIn = (classes: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', classes]];
const notTunnel: ExpressionSpecification = ['!=', ['coalesce', ['get', 'brunnel'], ''], 'tunnel'];

const width = (z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 18, z16 * 2];

/** Strade asfaltate (principali e secondarie): interruttore a parte, le forestali restano con i sentieri. */
export const ROAD_LAYER_IDS = ['road-minor-casing', 'road-minor', 'road-major-casing', 'road-major'] as const;

/**
 * `exclude`: area coperta dal nostro archivio di sentieri (osmTrails.ts); lì sentieri, percorsi e numeri
 * OpenFreeMap non si disegnano. Strade e impianti restano da OpenFreeMap ovunque. `visible`: sentieri, forestali e
 * impianti a fune; `roads`: strade (ROAD_LAYER_IDS).
 */
export function trailLayers(visible: boolean, exclude?: GeoJSON.Polygon | GeoJSON.MultiPolygon, sport: Sport = 'hiking', roads = visible): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const roadVisibility = roads ? 'visible' : 'none';
  const outside = (f: ExpressionSpecification): ExpressionSpecification => (exclude ? ['all', f, ['!', ['within', exclude]]] : f);
  const base = { source: LABELS_SOURCE_ID, layout: { visibility } } as const;
  const mtb = sport === 'mtb';
  const layers: LayerSpecification[] = [
    {
      ...base,
      id: 'trail-route',
      type: 'line',
      'source-layer': 'transportation_name',
      minzoom: 10,
      filter: outside(['any', ...ROUTE_SLOTS.map((i) => inNetwork(i, LONG_DISTANCE))]),
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ff8a2a', 'line-opacity': 0.55, 'line-width': width(3, 8) },
    },
    {
      // Bordo scuro sulle strade secondarie: solo sulla mappa topografica (applyTopoLook), sulle foto è trasparente.
      ...base,
      id: 'road-minor-casing',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', classIn(['tertiary', 'minor', 'service', 'busway']), notTunnel],
      layout: { visibility: roadVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#7a6a50', 'line-opacity': 0, 'line-width': width(1.6, 3.4) },
    },
    {
      ...base,
      id: 'road-minor',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['all', classIn(['tertiary', 'minor', 'service', 'busway']), notTunnel],
      layout: { visibility: roadVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fbf7ee', 'line-opacity': 0.85, 'line-width': width(0.6, 2.2) },
    },
    {
      // Bordo delle forestali (solo mappa topografica, vedi applyTopoLook): sulle foto è trasparente.
      ...base,
      id: 'road-track-casing',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['all', classIn(['track']), notTunnel],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#7a6a50', 'line-opacity': 0, 'line-width': width(1.4, 3) },
    },
    {
      ...base,
      id: 'road-track',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['all', classIn(['track']), notTunnel],
      paint: { 'line-color': '#f3e3bf', 'line-opacity': 0.9, 'line-width': width(0.6, 1.8), 'line-dasharray': [3, 1.5] },
    },
    {
      // Alone chiaro sotto i sentieri: restano leggibili anche su foto scure.
      ...base,
      id: 'trail-path-casing',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: outside(['all', classIn(['path']), notTunnel]),
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.5, 'line-width': width(2.2, 4.4) },
    },
    {
      // Sentieri rossi tratteggiati, come nelle carte escursionistiche.
      ...base,
      id: 'trail-path',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: outside(['all', classIn(['path']), notTunnel]),
      // In mountain bike: colore della scala MTB (campo `mtb_scale`), grigio sottile se non indicata.
      // In scialpinismo come in escursionismo (gli itinerari hanno un interruttore a parte).
      paint: mtb
        ? { 'line-color': MTB_COLOR(mtbScale('mtb_scale')), 'line-opacity': 0.9, 'line-width': widthIf(['>=', mtbScale('mtb_scale'), 0], [1, 2.6], [0.5, 1.2]) }
        : { 'line-color': '#e2382f', 'line-opacity': 0.95, 'line-width': width(0.7, 1.8), 'line-dasharray': [2, 1.4] },
    },
    {
      ...base,
      id: 'road-major-casing',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 7,
      filter: ['all', classIn(['motorway', 'trunk', 'primary', 'secondary']), notTunnel],
      layout: { visibility: roadVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#3b2a14', 'line-opacity': 0.55, 'line-width': width(2, 6) },
    },
    {
      ...base,
      id: 'road-major',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 7,
      filter: ['all', classIn(['motorway', 'trunk', 'primary', 'secondary']), notTunnel],
      layout: { visibility: roadVisibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#f6a04d', '#ffd982'], 'line-width': width(1.2, 4) },
    },
    {
      ...base,
      id: 'road-aerialway',
      type: 'line',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: classIn(['aerialway']),
      paint: { 'line-color': '#1d2a36', 'line-opacity': 0.9, 'line-width': width(0.8, 1.6) },
    },
    {
      // Numero del sentiero lungo il tracciato, su un'etichetta bianca come i segnavia.
      ...base,
      id: 'trail-ref',
      type: 'symbol',
      'source-layer': 'transportation_name',
      minzoom: 11,
      filter: outside(['any', ...ROUTE_SLOTS.map((i) => ['all', inNetwork(i, WALKING), ['has', `route_${i}_ref`]] as ExpressionSpecification)]),
      layout: {
        visibility,
        'text-field': WALK_REF,
        'text-font': ['Noto Sans Bold'],
        'text-size': 10.5,
        'symbol-placement': 'line',
        // Anche sulle curve strette (misurato: a Canazei z15 da 0 a 1 numero, a z13,5 da 1 a 2). Spaziatura 150 px
        // ripeteva troppo i numeri sui tratti lunghi (segnalato 2026-12-08): 300 px tra ripetizioni.
        'symbol-spacing': 300,
        'text-padding': 1,
        'text-max-angle': 90,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
      },
      paint: { 'text-color': '#b3261e', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 },
    },
  ];
  // Numeri e Alte Vie sono escursionistici: in mountain bike non si mostrano.
  return mtb ? layers.filter((l) => l.id !== 'trail-route' && l.id !== 'trail-ref') : layers;
}
