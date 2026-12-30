import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { HUT_LAYER_IDS, LABEL_LAYER_IDS, LABELS_SOURCE_ID } from './labels';
import { HD_DEM } from '../config/sources';
import { HD_TILE_SIZE } from '../dem/hdDem';
import { SLOPE_MINZOOM, SLOPE_PROTOCOL, slopeTilesUrl, TERRAIN_DEM_FACTOR } from '../dem/slopeTiles';

/**
 * Mappa topografica («Solo rilievo»): boschi, prati, rocce, ghiacciai e acque dai dati OpenFreeMap (schema OpenMapTiles,
 * dati OSM), sotto l'ombreggiatura. I riempimenti si vedono solo senza foto; con le foto restano spenti.
 */
export const TOPO_BACKGROUND = '#e6e7d3';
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
  'wood', '#9cc283',
  'grass', '#dbe6b4',
  'farmland', '#ebeacb',
  'rock', '#c6c6c3',
  'ice', '#f3f8fa',
  'sand', '#e8e0c0',
  'wetland', '#bcd6b5',
  '#e6e7d3',
];

/** Ombreggiatura dall'alto che annerisce le pendenze forti: solo nella mappa topografica. */
export const TOPO_SLOPE_LAYER_ID = 'topo-slope';

export const TOPO_LAYER_IDS = ['topo-landcover', 'topo-landuse', 'topo-water', 'topo-waterway', 'topo-region', 'topo-border'] as const;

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
      paint: { 'fill-color': '#f0ede6' },
    },
    { id: 'topo-water', type: 'fill', source: LABELS_SOURCE_ID, 'source-layer': 'water', layout, paint: { 'fill-color': '#8fc4f2' } },
    {
      id: 'topo-waterway',
      type: 'line',
      source: LABELS_SOURCE_ID,
      'source-layer': 'waterway',
      minzoom: 10,
      layout,
      paint: { 'line-color': '#5fa8e8', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2.2] },
    },
    // Confini di regione (tratteggiati) e di stato, come nelle carte.
    { id: 'topo-region', type: 'line', source: LABELS_SOURCE_ID, 'source-layer': 'boundary', minzoom: 5, filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], layout, paint: { 'line-color': '#7a4f86', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 14, 1.8], 'line-dasharray': [4, 2] } },
    { id: 'topo-border', type: 'line', source: LABELS_SOURCE_ID, 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], layout, paint: { 'line-color': '#5c3566', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 14, 3] } },
  ];
}

const w = (z12: number, z16: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 12, z12, 16, z16, 18, z16 * 2];

/** Altri strati che cambiano colore sulla mappa topografica: curve e piste carrozzabili scure (sulle foto sono chiare). */
const RESTYLE: { id: string; prop: string; topo: unknown; onlyIfString?: boolean; always?: boolean }[] = [
  { id: 'contour-line', prop: 'line-color', topo: ['match', ['get', 'level'], 1, 'rgba(80, 66, 45, 0.6)', 'rgba(80, 66, 45, 0.34)'] },
  { id: 'contour-label', prop: 'text-color', topo: '#5c4628' },
  { id: 'contour-label', prop: 'text-halo-color', topo: 'rgba(255, 255, 255, 0.85)' },
  // Forestali bianche con bordo, come nelle carte escursionistiche (tratteggio continuo).
  { id: 'road-track', prop: 'line-color', topo: '#ffffff', always: true },
  { id: 'road-track', prop: 'line-dasharray', topo: [1, 0], always: true },
  { id: 'road-track-casing', prop: 'line-opacity', topo: 0.85, always: true },
  { id: 'road-track', prop: 'line-width', topo: w(1.3, 3.2), always: true },
  { id: 'road-track-casing', prop: 'line-width', topo: w(2.4, 4.8), always: true },
  // Sentieri più marcati (nelle carte di riferimento sono ~2 px già a zoom 14).
  { id: 'trail-path', prop: 'line-width', topo: w(0.8, 2), onlyIfString: true, always: true },
  { id: 'osm-trail', prop: 'line-width', topo: w(0.8, 2), always: true },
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
  { id: 'osm-trail', prop: 'line-color', topo: ['case', ['has', 'hk'], '#c8102e', '#1d1d1b'], always: true },
  // Cartina come le carte escursionistiche (richiesta dell'utente, 2026-12-26, riferimento bergfex): solo senza foto.
  // Sentieri segnati a tratti rossi e bianchi: il bianco è il bordo sotto, largo poco più della linea.
  { id: 'osm-trail', prop: 'line-width', topo: ['interpolate', ['exponential', 1.5], ['zoom'], 12, ['case', ['has', 'hk'], 0.9, 0.6], 16, ['case', ['has', 'hk'], 1.7, 1.1], 18, ['case', ['has', 'hk'], 3, 2]] },
  { id: 'osm-trail', prop: 'line-dasharray', topo: ['case', ['has', 'hk'], ['literal', [3, 2.4]], ['literal', [3.5, 2.5]]] },
  { id: 'osm-trail-casing', prop: 'line-width', topo: ['interpolate', ['exponential', 1.5], ['zoom'], 12, ['case', ['has', 'hk'], 1.5, 1.1], 16, ['case', ['has', 'hk'], 2.6, 2], 18, ['case', ['has', 'hk'], 4.2, 3.2]] },
  { id: 'osm-trail-casing', prop: 'line-opacity', topo: ['case', ['has', 'hk'], 1, 0.25] },
  { id: 'road-major', prop: 'line-color', topo: ['match', ['get', 'class'], ['motorway', 'trunk'], '#ff8614', '#ffd21f'] },
  { id: 'road-major-casing', prop: 'line-color', topo: '#8a5a14' },
  { id: 'road-major-casing', prop: 'line-opacity', topo: 0.85 },
  { id: 'road-minor-casing', prop: 'line-color', topo: '#77776f' },
  { id: 'road-minor', prop: 'line-width', topo: w(1.8, 4.2) },
  { id: 'road-minor-casing', prop: 'line-width', topo: w(3.2, 6.2) },
  { id: 'road-track-casing', prop: 'line-color', topo: '#6f6f68' },
];
const photoPaint = new Map<string, unknown>();

/** Dimentica i colori «da foto» salvati per questi strati: vanno chiamata quando vengono ricreati (tornano nuovi, con lo stile da foto). */
export function forgetTopoPaint(ids: Iterable<string>): void {
  const set = new Set(ids);
  for (const key of [...photoPaint.keys()]) if (set.has(key.split('|')[0])) photoPaint.delete(key);
  for (const id of set) trailZoom.delete(id);
}

const TOPO_LABELS = { text: '#111417', halo: '#ffffff', water: '#1667c0' };
/** Numeri dei sentieri sulla cartina: cartellino rosso (nero per le ferrate) con bordo bianco, che si allarga col testo. */
const BADGES: [string, string][] = [['ref-badge', '#c8102e'], ['ref-badge-ferrata', '#111111']];

function badgeImage(color: string): ImageData | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(0, 0, 32, 32, 9);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(3, 3, 26, 26, 6);
  g.fill();
  return g.getImageData(0, 0, 32, 32);
}

/** Cartellini sui numeri dei sentieri (cartina) o alone come prima (foto). */
function applyBadges(map: MapLibreMap, topo: boolean): void {
  for (const [name, color] of BADGES) {
    if (!topo || map.hasImage(name)) continue;
    const img = badgeImage(color);
    if (img) map.addImage(name, img, { pixelRatio: 2, stretchX: [[10, 22]], stretchY: [[10, 22]], content: [6, 6, 26, 26] });
  }
  for (const id of ['osm-trail-ref', 'trail-ref']) {
    if (!map.getLayer(id)) continue;
    const image = id === 'osm-trail-ref' ? ['case', ['==', ['get', 'ferrata'], 1], 'ref-badge-ferrata', 'ref-badge'] : 'ref-badge';
    map.setLayoutProperty(id, 'icon-image', (topo ? image : undefined) as never);
    map.setLayoutProperty(id, 'icon-text-fit', topo ? 'both' : 'none');
    map.setLayoutProperty(id, 'icon-text-fit-padding', [0, 2, 0, 2]);
    map.setLayoutProperty(id, 'icon-rotation-alignment', 'viewport');
    map.setLayoutProperty(id, 'icon-pitch-alignment', 'viewport');
    if (topo) map.setPaintProperty(id, 'text-halo-width', 0);
  }
}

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

/**
 * I sentieri compaiono da qui, sulla cartina e sulle foto: più lontano erano una ragnatela rossa, e prima delle strade
 * secondarie e delle forestali, che i dati hanno solo da z12 (misurato 2026-12-26).
 */
export const TRAIL_ZOOM = 13;
/** I percorsi per la bici sono un itinerario scelto in Livelli: restano da qui. */
export const MTB_ZOOM = 12;
/** Curve di livello in automatico, sulla cartina: da qui (richiesta dell'utente, 2026-12-30). */
export const TOPO_CONTOUR_ZOOM = 14;
/** Scelta in Livelli: automatiche (sulla cartina, da vicino), sempre (anche sulle foto) o mai. */
export type ContourMode = 'auto' | 'on' | 'off';
const DETAIL_TRAILS = ['osm-trail', 'osm-trail-casing', 'osm-trail-ref', 'osm-trail-sac', 'osm-ferrata', 'osm-mtb', 'osm-mtb-casing', 'osm-mtb-route', 'osm-mtb-name', 'osm-mtb-ref', 'trail-path', 'trail-path-casing', 'trail-ref'] as const;
/** Zoom minimi originali degli strati ristretti. */
const trailZoom = new Map<string, number>();

function applyTrailZoom(map: MapLibreMap): void {
  for (const id of DETAIL_TRAILS) {
    const layer = map.getLayer(id);
    if (!layer) continue;
    if (!trailZoom.has(id)) trailZoom.set(id, layer.minzoom ?? 0);
    map.setLayerZoomRange(id, Math.max(id.startsWith('osm-mtb') ? MTB_ZOOM : TRAIL_ZOOM, trailZoom.get(id)!), 24);
  }
}

/** Roccia sulla cartina: i pendii molto ripidi del DTM (LiDAR dove c'è) in grigio, con la trama del rilievo. */
export const TOPO_ROCK_LAYER_ID = 'topo-rock';

function applyRock(map: MapLibreMap, on: boolean): void {
  if (map.getLayer(TOPO_ROCK_LAYER_ID)) return void map.setLayoutProperty(TOPO_ROCK_LAYER_ID, 'visibility', on ? 'visible' : 'none');
  if (!on || !map.getLayer('hillshade')) return;
  if (!map.getSource(TOPO_ROCK_LAYER_ID))
    // Stesso passo dello strato delle pendenze: nessuna tessera DEM in più.
    map.addSource(TOPO_ROCK_LAYER_ID, { type: 'raster', tiles: [slopeTilesUrl(SLOPE_PROTOCOL, 'rocce')], tileSize: HD_TILE_SIZE * TERRAIN_DEM_FACTOR, minzoom: SLOPE_MINZOOM, maxzoom: HD_DEM.maxzoom });
  map.addLayer({ id: TOPO_ROCK_LAYER_ID, type: 'raster', source: TOPO_ROCK_LAYER_ID, paint: { 'raster-fade-duration': 0 } }, 'hillshade');
}

/** Curve di livello secondo la scelta (vedi `ContourMode`). */
function applyContours(map: MapLibreMap, topo: boolean, mode: ContourMode): void {
  const shown = mode === 'on' || (mode === 'auto' && topo);
  for (const [id, from, chosen] of [['contour-line', TOPO_CONTOUR_ZOOM, 10], ['contour-label', TOPO_CONTOUR_ZOOM + 0.3, 12]] as const) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
    map.setLayerZoomRange(id, mode === 'on' ? chosen : from, 24);
  }
}

export function applyTopoLook(map: MapLibreMap, topo: boolean, slope = false, light: LightMode = 'sun', contours: ContourMode = 'auto'): void {
  applyContours(map, topo, contours);
  applyTrailZoom(map);
  // Con le pendenze o l'esposizione colorate il grigio confonderebbe.
  applyRock(map, topo && !slope);
  // Con le pendenze colorate sopra la mappa topografica i verdi dei boschi e dei prati le rendono indistinguibili:
  // riempimenti di copertura del suolo molto attenuati, sfondo neutro, niente ombra delle pendenze forti (misurato a occhio, 2026-12-14).
  const muted = topo && slope;
  // L'ombra delle pendenze forti è sostituita dallo strato della roccia (che senza DEM HD non c'è).
  if (map.getLayer(TOPO_SLOPE_LAYER_ID)) map.setLayoutProperty(TOPO_SLOPE_LAYER_ID, 'visibility', 'none');
  if (map.getLayer('topo-landcover')) map.setPaintProperty('topo-landcover', 'fill-opacity', muted ? 0.12 : 1);
  if (map.getLayer('topo-landuse')) map.setPaintProperty('topo-landuse', 'fill-opacity', muted ? 0.3 : 1);
  if (map.getLayer('label-peak')) map.setLayoutProperty('label-peak', 'text-size', ['interpolate', ['linear'], ['zoom'], 9, topo ? 12 : 11, 13, topo ? 15.5 : 12.5]);
  if (map.getLayer('hut-name')) map.setLayoutProperty('hut-name', 'text-size', topo ? 12.5 : 11.5);
  for (const id of TOPO_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', topo ? 'visible' : 'none');
  if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', muted ? TOPO_SLOPE_BACKGROUND : topo ? TOPO_BACKGROUND : PHOTO_BACKGROUND);
  if (map.getLayer('hillshade')) {
    applyLight(map, topo, light);
    // Sulla cartina ombra leggera e luci quasi trasparenti: più forti sbiadivano il verde del bosco e coprivano la roccia.
    map.setPaintProperty('hillshade', 'hillshade-exaggeration', muted ? 0.35 : topo ? 0.4 : 0.25);
    map.setPaintProperty('hillshade', 'hillshade-shadow-color', topo ? '#39423d' : '#1d2a36');
    // Le luci bianche piene sbiadivano la mappa (segnalato il 2026-12-28): ora quasi trasparenti anche sulle foto.
    map.setPaintProperty('hillshade', 'hillshade-highlight-color', topo ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255, 255, 255, 0.18)');
  }
  // Una proprietà può avere un valore per entrambe le basi (`always`) e uno solo per la cartina: con le foto vale il primo
  // (senza questo, la regola della cartina riportava il valore originale e i sentieri sulle foto si assottigliavano).
  const wanted = new Map<string, { r: (typeof RESTYLE)[number]; value: unknown }>();
  for (const r of RESTYLE) {
    if (!map.getLayer(r.id)) continue;
    const key = `${r.id}|${r.prop}`;
    if (!photoPaint.has(key)) photoPaint.set(key, map.getPaintProperty(r.id, r.prop as never));
    if (r.onlyIfString && typeof photoPaint.get(key) !== 'string') continue;
    if (topo || r.always) wanted.set(key, { r, value: r.topo });
    else if (!wanted.has(key)) wanted.set(key, { r, value: photoPaint.get(key) });
  }
  for (const { r, value } of wanted.values()) map.setPaintProperty(r.id, r.prop as never, value as never);
  for (const id of LABEL_LAYER_IDS) {
    if (!map.getLayer(id) || HUT_LAYER_IDS.includes(id)) continue;
    if (!photoLabelPaint.has(id)) photoLabelPaint.set(id, [map.getPaintProperty(id, 'text-color'), map.getPaintProperty(id, 'text-halo-color')]);
    const [color, halo] = photoLabelPaint.get(id)!;
    const water = id === 'label-water' || id === 'label-river';
    map.setPaintProperty(id, 'text-color', topo ? (water ? TOPO_LABELS.water : TOPO_LABELS.text) : (color as string));
    map.setPaintProperty(id, 'text-halo-color', topo ? TOPO_LABELS.halo : (halo as string));
  }
  if (map.getLayer('label-place-minor')) map.setLayoutProperty('label-place-minor', 'text-font', [topo ? 'Noto Sans Bold' : 'Noto Sans Regular']);
  applyBadges(map, topo);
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

/** Triangolo delle cime: scuro con bordo chiaro, si legge sulle foto e sulla cartina. */
function peakIcon(): ImageData | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 26;
  c.height = 24;
  const g = c.getContext('2d');
  if (!g) return null;
  g.beginPath();
  g.moveTo(13, 3);
  g.lineTo(23, 20);
  g.lineTo(3, 20);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 3.5;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#20262d';
  g.fill();
  return g.getImageData(0, 0, c.width, c.height);
}

/** Registra le icone subito e dopo ogni cambio di stile (che le azzera), prima che i simboli le chiedano. */
export function registerTopoImages(map: MapLibreMap): void {
  const icons = { 'hut-icon': hutIcon, 'peak-icon': peakIcon };
  const add = (): void => {
    for (const [id, draw] of Object.entries(icons)) {
      if (map.hasImage(id)) continue;
      const img = draw();
      if (img) map.addImage(id, img, { pixelRatio: 2 });
    }
  };
  map.on('styledata', add);
  map.on('styleimagemissing', (e) => {
    if (e.id in icons) add();
  });
}
