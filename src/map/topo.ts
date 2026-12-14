import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { HUT_LAYER_IDS, LABEL_LAYER_IDS, LABELS_SOURCE_ID } from './labels';

/**
 * Mappa topografica («Solo rilievo»): boschi, prati, rocce, ghiacciai e acque dai dati OpenFreeMap (schema OpenMapTiles,
 * dati OSM), sotto l'ombreggiatura. I riempimenti si vedono solo senza foto; con le foto restano spenti.
 */
export const TOPO_BACKGROUND = '#dfe5c8';
export const PHOTO_BACKGROUND = '#c9ced3';
/** Luce dell'ombreggiatura sulle foto: da sud (180°), come il sole che ha fatto le ombre fotografate; altezza 45°. */
export const PHOTO_LIGHT_DIRECTION = 180;
export const PHOTO_LIGHT_ALTITUDE = 45;
/**
 * Luce dell'ombreggiatura sulle foto (pulsante accanto alla bussola): sole da sud (fisso alla
 * geografia) o torcia dalla camera (fissa allo schermo: viene dall'alto a sinistra dello schermo, come nelle carte, e ruota con la camera).
 */
export type LightMode = 'sun' | 'camera';
export const LIGHT_MODES: readonly LightMode[] = ['sun', 'camera'];
const LIGHT_PAINT: Record<LightMode, { anchor: 'map' | 'viewport'; direction: number }> = {
  sun: { anchor: 'map', direction: PHOTO_LIGHT_DIRECTION },
  camera: { anchor: 'viewport', direction: 315 },
};
/** Luce della mappa topografica: da nord-ovest, la convenzione delle carte. */
export const TOPO_LIGHT_DIRECTION = 315;
/** Sfondo neutro chiaro della mappa topografica con le pendenze colorate. */
export const TOPO_SLOPE_BACKGROUND = '#eceeea';

/** Colori di copertura del suolo (IPOTESI di stile, da affinare a occhio contro i riferimenti). */
const LANDCOVER: ExpressionSpecification = [
  'match',
  ['get', 'class'],
  'wood', '#86ad76',
  'grass', '#d3e0a3',
  'farmland', '#e6ebc0',
  'rock', '#cfccc4',
  'ice', '#eef3f5',
  'sand', '#e8e0c0',
  'wetland', '#bcd6b5',
  '#dfe5c8',
];

/** Ombreggiatura dall'alto che annerisce le pendenze forti: solo nella mappa topografica. */
export const TOPO_SLOPE_LAYER_ID = 'topo-slope';

export const TOPO_LAYER_IDS = ['topo-landcover', 'topo-landuse', 'topo-water', 'topo-waterway'] as const;

export function topoLayers(visible: boolean): LayerSpecification[] {
  const layout = { visibility: visible ? 'visible' : 'none' } as const;
  return [
    { id: 'topo-landcover', type: 'fill', source: LABELS_SOURCE_ID, 'source-layer': 'landcover', layout, paint: { 'fill-color': LANDCOVER, 'fill-antialias': false } },
    {
      id: 'topo-landuse',
      type: 'fill',
      source: LABELS_SOURCE_ID,
      'source-layer': 'landuse',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'cemetery']]],
      layout,
      paint: { 'fill-color': '#e2ded6' },
    },
    { id: 'topo-water', type: 'fill', source: LABELS_SOURCE_ID, 'source-layer': 'water', layout, paint: { 'fill-color': '#a8cce0' } },
    {
      id: 'topo-waterway',
      type: 'line',
      source: LABELS_SOURCE_ID,
      'source-layer': 'waterway',
      minzoom: 10,
      layout,
      paint: { 'line-color': '#7fb2d4', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2.2] },
    },
  ];
}

const w = (z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 18, z16 * 2];

/** Altri strati che cambiano colore sulla mappa topografica: curve e piste carrozzabili scure (sulle foto sono chiare). */
const RESTYLE: { id: string; prop: string; topo: unknown; onlyIfString?: boolean; always?: boolean }[] = [
  { id: 'contour-line', prop: 'line-color', topo: ['match', ['get', 'level'], 1, 'rgba(92, 70, 40, 0.65)', 'rgba(92, 70, 40, 0.32)'] },
  { id: 'contour-label', prop: 'text-color', topo: '#5c4628' },
  { id: 'contour-label', prop: 'text-halo-color', topo: 'rgba(255, 255, 255, 0.85)' },
  // Forestali bianche con bordo, come nelle carte escursionistiche (tratteggio continuo).
  { id: 'road-track', prop: 'line-color', topo: '#ffffff', always: true },
  { id: 'road-track', prop: 'line-dasharray', topo: [1, 0], always: true },
  { id: 'road-track-casing', prop: 'line-opacity', topo: 0.85, always: true },
  { id: 'road-track', prop: 'line-width', topo: w(1.3, 3.2), always: true },
  { id: 'road-track-casing', prop: 'line-width', topo: w(2.4, 4.8), always: true },
  // Sentieri più marcati (nelle carte di riferimento sono ~2 px già a zoom 14).
  { id: 'trail-path', prop: 'line-width', topo: w(1.3, 3), onlyIfString: true, always: true },
  { id: 'osm-trail', prop: 'line-width', topo: w(1.4, 3), always: true },
  { id: 'osm-trail-casing', prop: 'line-opacity', topo: 0.6, always: true },
  { id: 'road-minor', prop: 'line-color', topo: '#ffffff', always: true },
  { id: 'road-minor', prop: 'line-opacity', topo: 1, always: true },
  { id: 'road-minor-casing', prop: 'line-opacity', topo: 0.8, always: true },
  // Sentieri scuri come nelle carte escursionistiche; le tinte per scala (SAC, MTB) sono espressioni e restano.
  { id: 'trail-path', prop: 'line-color', topo: '#2b2118', onlyIfString: true, always: true },
  // Numeri dei segnavia in riquadri rossi con testo bianco, come nei riferimenti (l'alone rosso fa da riquadro).
  { id: 'trail-ref', prop: 'text-color', topo: '#ffffff', always: true },
  { id: 'trail-ref', prop: 'text-halo-color', topo: '#c8281f', always: true },
  { id: 'trail-ref', prop: 'text-halo-width', topo: 3, always: true },
  { id: 'osm-trail-ref', prop: 'text-color', topo: '#ffffff', always: true },
  { id: 'osm-trail-ref', prop: 'text-halo-color', topo: ['case', ['==', ['get', 'ferrata'], 1], '#111111', '#c8281f'], always: true },
  { id: 'osm-trail-ref', prop: 'text-halo-width', topo: 3, always: true },
  { id: 'hut-name', prop: 'text-color', topo: '#2b2118' },
  // Sentieri ufficiali (con numero di segnavia, campo `hk`) rossi; le tracce senza numero nere.
  { id: 'osm-trail', prop: 'line-color', topo: ['case', ['has', 'hk'], '#d4281f', '#2b2118'], always: true },
];
const photoPaint = new Map<string, unknown>();

/** Dimentica i colori «da foto» salvati per questi strati: vanno chiamata quando vengono ricreati (tornano nuovi, con lo stile da foto). */
export function forgetTopoPaint(ids: Iterable<string>): void {
  const set = new Set(ids);
  for (const key of [...photoPaint.keys()]) if (set.has(key.split('|')[0])) photoPaint.delete(key);
}

const TOPO_LABELS = { text: '#26323c', halo: 'rgba(255, 255, 255, 0.9)', water: '#2f6f9a' };

/** Colori originali dei nomi (chiari con alone scuro, per le foto), salvati alla prima volta. */
const photoLabelPaint = new Map<string, [unknown, unknown]>();

/**
 * Passa lo stile tra mappa topografica (sfondo chiaro: nomi scuri con alone chiaro, ombreggiatura più marcata e calda)
 * e foto (come prima).
 */
/**
 * Sole simulato (simulatore del sole, sunBar.ts): finché è impostato guida la luce dell'ombreggiatura, sulle foto e
 * sulla cartina, al posto della luce scelta. `null` = spento.
 */
let simulatedSun: { azimuth: number; altitude: number } | null = null;
export function setSimulatedSun(sun: { azimuth: number; altitude: number } | null): void {
  simulatedSun = sun;
}

/** Direzione, altezza e àncora della luce: sole simulato se attivo, altrimenti NW sulla cartina e la scelta sulle foto. */
export function applyLight(map: MapLibreMap, topo: boolean, light: LightMode): void {
  if (!map.getLayer('hillshade')) return;
  const sun = simulatedSun;
  const l = sun
    ? { anchor: 'map' as const, direction: sun.azimuth, altitude: Math.max(1, sun.altitude) }
    : topo
      ? { anchor: 'map' as const, direction: TOPO_LIGHT_DIRECTION, altitude: PHOTO_LIGHT_ALTITUDE }
      : { ...LIGHT_PAINT[light], altitude: PHOTO_LIGHT_ALTITUDE };
  map.setPaintProperty('hillshade', 'hillshade-illumination-anchor', l.anchor);
  map.setPaintProperty('hillshade', 'hillshade-illumination-direction', l.direction);
  map.setPaintProperty('hillshade', 'hillshade-illumination-altitude', l.altitude);
}

export function applyTopoLook(map: MapLibreMap, topo: boolean, slope = false, light: LightMode = 'sun'): void {
  // Con le pendenze colorate sopra la mappa topografica i verdi dei boschi e dei prati le rendono indistinguibili:
  // riempimenti di copertura del suolo molto attenuati, sfondo neutro, niente ombra delle pendenze forti (misurato a occhio, 2026-12-14).
  const muted = topo && slope;
  if (map.getLayer(TOPO_SLOPE_LAYER_ID)) map.setLayoutProperty(TOPO_SLOPE_LAYER_ID, 'visibility', topo && !slope ? 'visible' : 'none');
  if (map.getLayer('topo-landcover')) map.setPaintProperty('topo-landcover', 'fill-opacity', muted ? 0.12 : 1);
  if (map.getLayer('topo-landuse')) map.setPaintProperty('topo-landuse', 'fill-opacity', muted ? 0.3 : 1);
  if (map.getLayer('label-peak')) map.setLayoutProperty('label-peak', 'text-size', topo ? 15.5 : 12.5);
  if (map.getLayer('hut-name')) map.setLayoutProperty('hut-name', 'text-size', topo ? 12.5 : 11.5);
  for (const id of TOPO_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', topo ? 'visible' : 'none');
  if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', muted ? TOPO_SLOPE_BACKGROUND : topo ? TOPO_BACKGROUND : PHOTO_BACKGROUND);
  if (map.getLayer('hillshade')) {
    applyLight(map, topo, light);
    map.setPaintProperty('hillshade', 'hillshade-exaggeration', muted ? 0.45 : topo ? 0.8 : 0.35);
    map.setPaintProperty('hillshade', 'hillshade-shadow-color', topo ? '#2b3430' : '#1d2a36');
    map.setPaintProperty('hillshade', 'hillshade-highlight-color', topo ? '#fffbe3' : '#ffffff');
  }
  for (const r of RESTYLE) {
    if (!map.getLayer(r.id)) continue;
    const key = `${r.id}|${r.prop}`;
    if (!photoPaint.has(key)) photoPaint.set(key, map.getPaintProperty(r.id, r.prop as never));
    if (r.onlyIfString && typeof photoPaint.get(key) !== 'string') continue;
    map.setPaintProperty(r.id, r.prop as never, (topo || r.always ? r.topo : photoPaint.get(key)) as never);
  }
  for (const id of LABEL_LAYER_IDS) {
    if (!map.getLayer(id) || HUT_LAYER_IDS.includes(id)) continue;
    if (!photoLabelPaint.has(id)) photoLabelPaint.set(id, [map.getPaintProperty(id, 'text-color'), map.getPaintProperty(id, 'text-halo-color')]);
    const [color, halo] = photoLabelPaint.get(id)!;
    const water = id === 'label-water' || id === 'label-river';
    map.setPaintProperty(id, 'text-color', topo ? (water ? TOPO_LABELS.water : TOPO_LABELS.text) : (color as string));
    map.setPaintProperty(id, 'text-halo-color', topo ? TOPO_LABELS.halo : (halo as string));
  }
}

/** Icona del rifugio (quadrato arancione arrotondato con casetta bianca), disegnata al volo: nessun file di sprite. */
function hutIcon(): ImageData | null {
  if (typeof document === 'undefined') return null;
  const size = 44;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(1, 1, size - 2, size - 2, 9);
  g.fill();
  g.fillStyle = '#e8731a';
  g.beginPath();
  g.roundRect(4, 4, size - 8, size - 8, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(size / 2, 11);
  g.lineTo(34, 22);
  g.lineTo(31, 22);
  g.lineTo(31, 33);
  g.lineTo(25, 33);
  g.lineTo(25, 26);
  g.lineTo(19, 26);
  g.lineTo(19, 33);
  g.lineTo(13, 33);
  g.lineTo(13, 22);
  g.lineTo(10, 22);
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, size, size);
}

/** Registra le icone subito e dopo ogni cambio di stile (che le azzera), prima che i simboli le chiedano. */
export function registerTopoImages(map: MapLibreMap): void {
  const add = (): void => {
    if (map.hasImage('hut-icon')) return;
    const img = hutIcon();
    if (img) map.addImage('hut-icon', img, { pixelRatio: 2 });
  };
  map.on('styledata', add);
  map.on('styleimagemissing', (e) => {
    if (e.id === 'hut-icon') add();
  });
}
