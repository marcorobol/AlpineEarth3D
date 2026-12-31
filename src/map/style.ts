import type { StyleSpecification, SourceSpecification, LayerSpecification } from 'maplibre-gl';
import { BASE_LOWRES_ID, BASE_WORLD_ID, BASE_WORLD_MAXZOOM, BASE_LOWRES_MAXZOOM, BASE_LOWRES_SOURCE_ID, ESRI_WORLD_ID, HD_DEM, IMAGERY, LABELS, MAPTERHORN, S2_RECENT_ID, type ImagerySet, type ImagerySource } from '../config/sources';
import { DSM_PROTOCOL, HD_PROTOCOL, HD_TILE_SIZE } from '../dem/hdProtocol';
import { SHADOW_MINZOOM, SHADOW_PROTOCOL, shadowTilesUrl } from '../dem/shadowTiles';
import { SLOPE_MINZOOM, SLOPE_PROTOCOL, slopeTilesUrl, TERRAIN_DEM_FACTOR } from '../dem/slopeTiles';
import { DEFAULT_SLOPE_PALETTE } from '../config/slopePalettes';
import { ALPINE_SOURCE_ID, alpineLayers, alpineSource } from './alpine';
import { labelLayers, labelSource, LABELS_SOURCE_ID, ridgeSource, RIDGES_SOURCE_ID } from './labels';
import { trailLayers } from './trails';
import { skitourLayers, skitoursSource, SKITOURS_SOURCE_ID } from './skitours';
import { clubSkiLayers, clubSkiSource, CLUB_SKI_SOURCE_ID } from './clubSki';
import { skitourFrLayers, skitourFrSource, SKITOUR_FR_SOURCE_ID } from './skitourFr';
import { osmPisteLayers, osmSkiRouteLayers, osmTrailLayers, osmTrailsSource, OSM_TRAILS_POLYGON, OSM_TRAILS_SOURCE_ID, type Sport } from './osmTrails';
import { PHOTO_LIGHT_ALTITUDE, PHOTO_LIGHT_DIRECTION, topoLayers, TOPO_SLOPE_LAYER_ID } from './topo';
import { contourLayers, contourSource, CONTOURS_SOURCE_ID } from './contours';
import { cascadeUrl } from './cascade';
import { coverageLayer, coverageSource, COVERAGE_SOURCE_ID } from './terrainCoverage';

export const TERRAIN_SOURCE_ID = 'dem-terrain';
export const HILLSHADE_SOURCE_ID = 'dem-hillshade';
export const HILLSHADE_LAYER_ID = 'hillshade';
export const SLOPE_SOURCE_ID = 'dem-slope';
export const SLOPE_LAYER_ID = 'slope';
export const SHADOW_SOURCE_ID = 'dem-shadow';
export const SHADOW_LAYER_ID = 'shadow';

/** hd = terreno nudo (DTM); dsm = superficie con edifici e alberi (solo Alto Adige). */
export type TerrainMode = 'hd' | 'dsm' | 'mapterhorn';

export const imageryLayerId = (id: string): string => `img-${id}`;

export interface StyleOptions {
  terrain: TerrainMode;
  imagerySet: ImagerySet;
  hillshade: boolean;
  /** Nomi di cime, località, strade e acque (OpenFreeMap). */
  labels?: boolean;
  /** Strade, sentieri e impianti a fune (stesse tessere dei nomi). */
  trails?: boolean;
  /** Archivio PMTiles dei sentieri OSM delle Alpi e di Lyngen (osmTrails.ts); senza, solo i sentieri OpenFreeMap. */
  osmTrailsUrl?: string;
  /** Mappa dei sentieri: escursionismo o mountain bike (default escursionismo). */
  sport?: Sport;
  /** Copia statica degli itinerari Camptocamp (skitours.ts): si carica solo con lo scialpinismo acceso. */
  skitoursUrl?: string;
  /** Archivio delle tracce dei topo skitour.fr (skitourFr.ts): solo con lo scialpinismo acceso. */
  skitourFrUrl?: string;
  /** GeoJSON dei nomi delle creste (labels.ts); senza, nessun nome di cresta. */
  ridgesUrl?: string;
  /** Itinerari di scialpinismo dei club alpini (clubSki.ts): solo con lo scialpinismo acceso. */
  clubSkiUrl?: string;
  /** Itinerari di alpinismo Camptocamp (alpine.ts): archivio PMTiles; visibili con `alpine`. */
  alpineUrl?: string;
  alpine?: boolean;
  /** Scialpinismo (interruttore a parte): itinerari OSM, skitour.fr e Camptocamp, sopra qualunque mappa. */
  ski?: boolean;
  /** Strade asfaltate (interruttore a parte dai sentieri); senza valore come `trails`. */
  roads?: boolean;
  /** Curve di livello: URL delle tessere (da setupContours) e visibilità. Senza URL non c'è il livello. */
  contours?: { url: string; visible: boolean };
  /** Attribuzioni di strati DEM HD facoltativi (es. tessere locali Trentino). */
  extraDemAttribution?: string[];
  /** Alta qualità su richiesta: mesh del terreno 2× più fitta (più tessere DEM). */
  highQuality?: boolean;
  /** Pendenze colorate derivate dal DEM HD (slopeTiles.ts): visibilità e colorazione (id in slopePalettes.ts). */
  slope?: { visible: boolean; palette: string };
  /** Ombre portate del sole derivate dal DEM (shadowTiles.ts): visibilità e posizione del sole (gradi). */
  sun?: { visible: boolean; azimuth: number; altitude: number };
}

/**
 * Fattore di infittimento della mesh in alta qualità. MapLibre disegna ogni tessera di terreno con una griglia
 * fissa: dichiarare tessere DEM grandi la metà fa usare il livello successivo, quindi 2× vertici per lato
 * (misurato 2026-12-07 al Sella: 52 → 123 tessere DEM, 15 → 17 ms per fotogramma; 4× costa il doppio e migliora poco).
 */
export const HQ_MESH_FACTOR = 2;

/**
 * `overlay`: sorgente per uno strato che deriva dal DEM (ombreggiatura, pendenze) e deve chiedere le
 * stesse tessere della mesh. Il terreno le chiede al livello di un passo doppio di quello dichiarato
 * (TERRAIN_DEM_FACTOR) e arrotonda per difetto; la sorgente dello strato, da sola, ne chiedeva uno
 * più fine (misurato 2026-12-08 al Sassolungo a zoom 15: l'ombreggiatura caricava z17 contro z16,
 * 64 tessere DEM su 72 in più, 122 richieste).
 */
export function demSource(mode: TerrainMode, extra: string[] = [], meshFactor = 1, overlay = false): SourceSpecification {
  if (mode === 'hd' || mode === 'dsm') {
    return {
      type: 'raster-dem',
      tiles: [`${mode === 'dsm' ? DSM_PROTOCOL : HD_PROTOCOL}://{z}/{x}/{y}`],
      tileSize: (overlay ? HD_TILE_SIZE * TERRAIN_DEM_FACTOR : HD_TILE_SIZE) / meshFactor,
      maxzoom: HD_DEM.maxzoom,
      encoding: 'terrarium',
      // Uguale con e senza edifici e alberi: il cambio di modo cambia solo le tessere della sorgente.
      attribution: [HD_DEM.dsmAttribution, ...extra, HD_DEM.attribution, MAPTERHORN.attribution].join('; '),
    };
  }
  return {
    type: 'raster-dem',
    tiles: MAPTERHORN.tiles,
    tileSize: MAPTERHORN.tileSize,
    maxzoom: MAPTERHORN.maxzoom,
    encoding: MAPTERHORN.encoding,
    attribution: MAPTERHORN.attribution,
  };
}

/**
 * Foto aeree a cascata (src/map/cascade.ts): ogni fonte sa quali fonti visibili le stanno sopra e non chiede le tessere
 * che quelle coprono già. Escluso il "Sentinel-2 di un giorno", che cambia URL con la data e ha le sue nubi.
 */
export const isCascaded = (s: ImagerySource): boolean => s.id !== S2_RECENT_ID;

/** Fonti visibili (in `visible`) disegnate sopra `id`, dalla più alta. */
export function cascadeAbove(visible: readonly string[], id: string): string[] {
  const order = drawOrder().filter((s) => isCascaded(s) && (s.id === id || visible.includes(s.id)));
  const i = order.findIndex((s) => s.id === id);
  return i < 0 ? [] : order.slice(i + 1).reverse().map((s) => s.id);
}

/** URL delle tessere della fonte con le fonti visibili sopra. */
export function imageryTiles(s: ImagerySource, visible: readonly string[]): string[] {
  return isCascaded(s) ? [cascadeUrl(s.id, visible.includes(s.id) ? cascadeAbove(visible, s.id) : [])] : s.tiles;
}

function rasterSource(s: ImagerySource, visible: readonly string[]): SourceSpecification {
  return {
    type: 'raster',
    tiles: imageryTiles(s, visible),
    tileSize: s.tileSize,
    ...(s.minzoom ? { minzoom: s.minzoom } : {}),
    maxzoom: s.maxzoom,
    ...(s.bounds ? { bounds: s.bounds } : {}),
    attribution: s.attribution,
  };
}

/** Fonti dal basso verso l'alto, come sono disegnate. */
export const drawOrder = (): ImagerySource[] => [...IMAGERY].sort((a, b) => drawRank(a) - drawRank(b));

/**
 * Ordine di disegno: fallback in fondo; poi le fonti che alle basse risoluzioni mostrano
 * immagini anche oltre confine (Baviera, poi Svizzera); poi Trentino 2015; sopra AGEA (colori più vivaci, scelta
 * dell'utente 2026-12-11), Austria e Francia; in cima l'Alto Adige. Fuori copertura sono tutte trasparenti, quindi dove ci sono più fonti
 * vince quella più in alto.
 */
export function drawRank(s: ImagerySource): number {
  if (s.fallback) return 0;
  // Esri copre tutto il mondo: sopra Sentinel-2, sotto ogni ortofoto ufficiale.
  if (s.id === ESRI_WORLD_ID) return 0.5;
  if (s.id.startsWith('de-')) return 1;
  if (s.id.startsWith('ch-')) return 2;
  if (s.id.startsWith('tn-')) return 2.5;
  if (/^(agea|at|fr)-/.test(s.id)) return 3;
  return 4;
}

/**
 * Stile completo. Tutti i layer immagine sono presenti; la combinazione scelta
 * ne rende visibili alcuni, così cambiare anno/stagione non ricarica lo stile.
 */
/**
 * Strade e sentieri OpenFreeMap più, se c'è l'archivio, i sentieri OSM delle Alpi e di Lyngen, nello stile dell'attività
 * (visibili se `visible`) e le piste da sci (visibili se `pistes`: sulla cartina sempre, sulle foto con il pulsante delle
 * strade); sopra, con l'interruttore dello scialpinismo (`ski`), itinerari OSM, topo
 * skitour.fr e in cima Camptocamp, ognuno se la sua sorgente c'è. Tutti sotto i nomi. Usato anche per cambiare
 * mappa senza ricostruire lo stile.
 */
export function trailStack(visible: boolean, sport: Sport, osmTrails: boolean, skitours = false, skitourFr = false, ski = false, roads = visible, clubSki = false, pistes = roads): LayerSpecification[] {
  const trails = underRoads(osmTrails ? [...trailLayers(visible, OSM_TRAILS_POLYGON, sport, roads), ...osmTrailLayers(visible, sport)] : trailLayers(visible, undefined, sport, roads));
  const base = osmTrails ? [...trails, ...osmPisteLayers(pistes)] : trails;
  if (!ski) return base;
  return [...base, ...(osmTrails ? osmSkiRouteLayers(true) : []), ...(clubSki ? clubSkiLayers(true) : []), ...(skitourFr ? skitourFrLayers(true) : []), ...(skitours ? skitourLayers(true) : [])];
}

/**
 * Linee dei sentieri a piedi: stanno sotto le strade asfaltate, dove si sovrappongono si legge la strada; restano
 * sopra le forestali, dove spesso passa il segnavia.
 */
const FOOT_LINES = new Set(['trail-path-casing', 'trail-path', 'osm-trail-casing', 'osm-trail']);

function underRoads(layers: LayerSpecification[]): LayerSpecification[] {
  const asphalt = (l: LayerSpecification): boolean => /^road-(minor|major)/.test(l.id);
  const rest = layers.filter((l) => !asphalt(l));
  const last = rest.reduce((at, l, i) => (FOOT_LINES.has(l.id) ? i : at), -1);
  if (last < 0) return layers;
  return [...rest.slice(0, last + 1), ...layers.filter(asphalt), ...rest.slice(last + 1)];
}

export function buildStyle(o: StyleOptions): StyleSpecification {
  const meshFactor = o.highQuality ? HQ_MESH_FACTOR : 1;
  const sources: Record<string, SourceSpecification> = {
    // Due sorgenti separate per terreno e hillshade, come raccomandato da MapLibre;
    // con il DEM HD chiedono le stesse tessere (stesso livello: vedi TERRAIN_DEM_FACTOR), condivise dalla cache del protocollo.
    [TERRAIN_SOURCE_ID]: demSource(o.terrain, o.extraDemAttribution, meshFactor),
    [HILLSHADE_SOURCE_ID]: demSource(o.terrain, o.extraDemAttribution, meshFactor, true),
  };
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#c9ced3' } },
    // Mappa topografica: riempimenti sotto le foto, visibili solo con "Solo rilievo" (src/map/topo.ts).
    ...topoLayers(o.imagerySet.id === 'rilievo'),
  ];
  // Strato fisso a bassa risoluzione sotto le foto: visibile quando lo è lo sfondo Sentinel-2 (applyImageryVisibility).
  const baseSource = IMAGERY.find((s) => s.id === BASE_LOWRES_SOURCE_ID);
  if (baseSource) {
    const visibility = o.imagerySet.layers.includes(BASE_LOWRES_SOURCE_ID) ? 'visible' : 'none';
    // Due strati: il mondo a z4 (sempre completo grazie al precarico) e sopra z6 (più nitido dove le tessere ci sono già).
    for (const [id, maxzoom] of [[BASE_WORLD_ID, BASE_WORLD_MAXZOOM], [BASE_LOWRES_ID, BASE_LOWRES_MAXZOOM]] as const) {
      sources[id] = { type: 'raster', tiles: baseSource.tiles, tileSize: baseSource.tileSize, maxzoom, attribution: baseSource.attribution };
      layers.push({ id, type: 'raster', source: id, layout: { visibility }, paint: { 'raster-fade-duration': 0 } });
    }
  }
  for (const s of drawOrder()) {
    sources[s.id] = rasterSource(s, o.imagerySet.layers);
    layers.push({
      id: imageryLayerId(s.id),
      type: 'raster',
      source: s.id,
      layout: { visibility: o.imagerySet.layers.includes(s.id) ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 200 },
    });
  }
  // Pendenze: sopra le foto e sotto l'ombreggiatura (che dà il rilievo ai colori pieni), curve, sentieri
  // e nomi. Stesso livello delle tessere DEM del terreno (TERRAIN_DEM_FACTOR), ma sempre DTM:
  // se il terreno visualizzato è DSM possono servire richieste aggiuntive per il DTM.
  if (o.terrain !== 'mapterhorn') {
    sources[SLOPE_SOURCE_ID] = {
      type: 'raster',
      tiles: [slopeTilesUrl(SLOPE_PROTOCOL, o.slope?.palette ?? DEFAULT_SLOPE_PALETTE)],
      tileSize: (HD_TILE_SIZE / meshFactor) * TERRAIN_DEM_FACTOR,
      minzoom: SLOPE_MINZOOM,
      maxzoom: HD_DEM.maxzoom,
    };
    layers.push({
      id: SLOPE_LAYER_ID,
      type: 'raster',
      source: SLOPE_SOURCE_ID,
      layout: { visibility: o.slope?.visible ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 200 },
    });
  }
  layers.push({
    id: HILLSHADE_LAYER_ID,
    type: 'hillshade',
    source: HILLSHADE_SOURCE_ID,
    layout: { visibility: o.hillshade ? 'visible' : 'none' },
    paint: {
      'hillshade-exaggeration': 0.25,
      'hillshade-shadow-color': '#1d2a36',
      // Luce fissa alla geografia (non allo schermo: ruotando la vista i versanti non cambiano) e da sud, come il sole
      // nelle ortofoto (le ombre fotografate cadono a nord). Nella mappa topografica NW, come nelle carte (topo.ts).
      'hillshade-illumination-anchor': 'map',
      'hillshade-illumination-direction': PHOTO_LIGHT_DIRECTION,
      'hillshade-illumination-altitude': PHOTO_LIGHT_ALTITUDE,
    },
  });
  // Solo mappa topografica: luce dall'alto, le pendenze forti diventano grigie (pareti e pietraie come nelle carte).
  layers.push({
    id: TOPO_SLOPE_LAYER_ID,
    type: 'hillshade',
    source: HILLSHADE_SOURCE_ID,
    layout: { visibility: o.hillshade && o.imagerySet.id === 'rilievo' ? 'visible' : 'none' },
    paint: {
      'hillshade-method': 'basic',
      'hillshade-illumination-direction': 0,
      'hillshade-illumination-altitude': 90,
      'hillshade-exaggeration': 0.5,
      'hillshade-shadow-color': '#5b5f5c',
      'hillshade-highlight-color': 'rgba(255, 255, 255, 0)',
      'hillshade-accent-color': 'rgba(255, 255, 255, 0)',
    },
  });
  // Simulatore del sole: ombre portate nette sopra l'ombreggiatura, sotto curve di livello, sentieri e nomi.
  if (o.terrain !== 'mapterhorn') {
    sources[SHADOW_SOURCE_ID] = {
      type: 'raster',
      tiles: [shadowTilesUrl(SHADOW_PROTOCOL, o.sun?.azimuth ?? 180, o.sun?.altitude ?? 45)],
      tileSize: (HD_TILE_SIZE / meshFactor) * TERRAIN_DEM_FACTOR,
      minzoom: SHADOW_MINZOOM,
      maxzoom: HD_DEM.maxzoom,
    };
    layers.push({
      id: SHADOW_LAYER_ID,
      type: 'raster',
      source: SHADOW_SOURCE_ID,
      layout: { visibility: o.sun?.visible ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 0 },
    });
  }
  if (o.contours) {
    sources[CONTOURS_SOURCE_ID] = contourSource(o.contours.url);
    layers.push(...contourLayers(o.contours.visible));
  }
  // Aree delle sorgenti Mapterhorn (invisibili): la barra informativa dice da quale dato viene il terreno.
  sources[COVERAGE_SOURCE_ID] = coverageSource();
  layers.push(coverageLayer());
  sources[LABELS_SOURCE_ID] = labelSource();
  sources[RIDGES_SOURCE_ID] = ridgeSource(o.ridgesUrl);
  if (o.osmTrailsUrl) sources[OSM_TRAILS_SOURCE_ID] = osmTrailsSource(o.osmTrailsUrl);
  const skitours = Boolean(o.ski && o.skitoursUrl);
  if (skitours && o.skitoursUrl) sources[SKITOURS_SOURCE_ID] = skitoursSource(o.skitoursUrl);
  const skitourFr = Boolean(o.ski && o.skitourFrUrl);
  if (skitourFr && o.skitourFrUrl) sources[SKITOUR_FR_SOURCE_ID] = skitourFrSource(o.skitourFrUrl);
  const clubSki = Boolean(o.ski && o.clubSkiUrl);
  if (clubSki && o.clubSkiUrl) sources[CLUB_SKI_SOURCE_ID] = clubSkiSource(o.clubSkiUrl);
  if (o.alpine && o.alpineUrl) sources[ALPINE_SOURCE_ID] = alpineSource(o.alpineUrl);
  layers.push(...trailStack(o.trails ?? false, o.sport ?? 'hiking', Boolean(o.osmTrailsUrl), skitours, skitourFr, o.ski ?? false, o.roads ?? o.trails ?? false, clubSki, (o.roads ?? o.trails ?? false) || o.imagerySet.id === 'rilievo'), ...(o.alpine && o.alpineUrl ? alpineLayers(true) : []), ...labelLayers(o.labels ?? false));
  return {
    version: 8,
    glyphs: LABELS.glyphs,
    sources,
    layers,
    // Rilievo sempre in scala reale: nessuna esagerazione verticale (decisione 2026-12-06).
    terrain: { source: TERRAIN_SOURCE_ID, exaggeration: 1 },
    sky: {
      'sky-color': '#7fa6cc',
      'horizon-color': '#dfe6ee',
      'fog-color': '#e6ebf0',
      'sky-horizon-blend': 0.55,
      'horizon-fog-blend': 0.65,
      'fog-ground-blend': 0.88,
      'atmosphere-blend': 0.55,
    },
  };
}
