import { PISTE_LAYER_IDS } from './map/osmTrails';
import { registerPhaseProtocol } from './weather/phaseTiles';
import { FRESH_LAYER_ID, FreshSnow } from './weather/freshSnow';
import { App as NativeApp } from '@capacitor/app';
import { LiveView } from './live/panel';
import { liveIdFrom } from './config/appLinks';
import { appReturnUrl, isAppReturn, returnSearch } from './native/oauthReturn';
import { showBackToApp } from './ui/backToApp';
import { showWelcome } from './ui/invite';
import { canRecord, RecorderPanel, type RecorderPlugin } from './native/recorder';
import { showShareChooser } from './ui/shareChooser';
import { Share } from '@capacitor/share';
import { PUBLIC_APP_URL } from './config/appLinks';
import { DEPTH_LAYER_ID, SnowDepth } from './weather/snowDepth';
import { WinterPanel, type WinterCard } from './ui/winterPanel';
import { StationsLayer } from './stations/layer';
import { legacyStravaOn, rowId, type LinkedId, type SourceId } from './activities/sources';
import { CARD_OPEN_EVENT } from './ui/bottomCard';
import { demLayerAttribution, hdTerrainDetail } from './dem/terrainDetail';
import { LAST_VIEW_KEY, parseLastView } from './lib/lastView';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
// MapLibre 6 cerca il worker accanto al proprio modulo: con il pre-bundling di Vite
// quel file non esiste (504). Il worker è autonomo, quindi lo serviamo come asset.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { BASE_LOWRES_ID, BASE_LOWRES_SOURCE_ID, BASE_WORLD_ID, HD_DEM, LYNGEN_BOUNDS, IMAGERY, IMAGERY_SETS, MAPTERHORN, PLACES, RELIEF_SET_ID, S2_RECENT, S2_RECENT_ID, S2_SEASONS_ID, SEARCH, START_PLACE, WORKER_URL, imageryById, setS2Date, type Place } from './config/sources';
import { bestPerMonth, lastFullMonths, pickDefaultDate, searchS2Dates, searchS2Range, type MonthBest, type S2Date } from './lib/s2';
import { S2_REGION } from '../worker/s2Region';
import { LABEL_LAYER_IDS, LABELS_SOURCE_ID } from './map/labels';
import { applyLight, applyTopoLook, forgetTopoPaint, LIGHT_MODES, registerTopoImages, setSimulatedSun, TOPO_CONTOUR_ZOOM, type ContourMode, type LightMode } from './map/topo';
import { prefetchWorld } from './map/worldPrefetch';
import { OSM_TRAILS_SOURCE_ID, SPORTS, type Sport } from './map/osmTrails';
import { OSM_TRAILS_ARCHIVE } from './config/osmTrails';
import { Protocol as PmtilesProtocol } from 'pmtiles';
import { CONTOURS_SOURCE_ID, setupContours } from './map/contours';
import { buildStyle, trailStack, drawRank, isCascaded, HILLSHADE_LAYER_ID, HILLSHADE_SOURCE_ID, imageryLayerId, imageryTiles, SHADOW_LAYER_ID, SHADOW_SOURCE_ID, SLOPE_LAYER_ID, SLOPE_SOURCE_ID, TERRAIN_SOURCE_ID, type TerrainMode } from './map/style';
import { registerPatProtocol } from './map/patProtocol';
import { registerWhiteMaskProtocol } from './map/whiteMaskProtocol';
import { registerCascadeProtocol } from './map/cascade';
import { registerServiceWorker } from './offline/offline';
import { offerInstall } from './offline/install';
import { watchApkUpdates, watchUpdates } from './offline/update';
import { OfflinePanel, type ZoneDownloader } from './ui/offlinePanel';
import { planDownload, runDownload, type DownloadEnv } from './offline/download';
import { viewFootprint } from './offline/tiles';
import { mapterhornSourceAt } from './map/terrainCoverage';
import { groundPixelM } from './lib/mercator';
import { MyLocation } from './map/myLocation';
import { arrivalZoom, coordsText, openSharedFromUrl, SharedPin } from './map/sharedPin';
import { covers, drawnAtZoom, topCoveringSource } from './map/coverage';
import { drawSetPreview, previewKey } from './map/setPreview';
import { createHdDem } from './dem/setup';
import { SWISS_BOUNDS } from './dem/swissDsm';
import { DSM_PROTOCOL, HD_PROTOCOL, registerHdProtocol } from './dem/hdProtocol';
import { ASPECT_MIN_SLOPE, ASPECT_PALETTE, aspectRose } from './dem/aspect';
import { legendClose } from './ui/legendClose';
import { routeOfflineBlock } from './offline/route';
import { initRouteProfile } from './profile/panel';
import { announceRelease } from './ui/whatsNew';
import { routeChips } from './ui/routeChips';
import { SLOPE_PROTOCOL, registerSlopeProtocol, slopeTilesUrl, SlopeTiles } from './dem/slopeTiles';
import { registerShadowProtocol, SHADOW_PROTOCOL, shadowTilesUrl, ShadowTiles } from './dem/shadowTiles';
import { civilMinutes, civilToDate, inUserZone, sunPosition, sunTimes, timeZoneAt, todayCivil, zoneLabel } from './lib/sun';
import { SunBar } from './ui/sunBar';
import { projectSun, sunMarker } from './map/sunSky';
import { DEFAULT_SLOPE_PALETTE, SLOPE_PALETTES } from './config/slopePalettes';
import { PlaceTitle } from './ui/placeTitle';
import { PlaceHistory, entryFromPlace } from './search/history';
import { searchPlaces, type SearchResult } from './search/photon';
import { searchNominatim } from './search/nominatim';
import { describePlace, distanceKm, pickLocality, type NamedPoint } from './map/locality';
import { ControlRail, setCycleMode } from './ui/controlRail';
import { SlopeLegend } from './ui/slopeLegend';
import { ICON } from './ui/icons';
import { confirmDialog } from './ui/confirmDialog';
import { MenuSheet } from './ui/menuSheet';
import { LayersSheet } from './ui/layersSheet';
import { legacyCopy, shareLink } from './ui/share';
import { snapshot } from './map/snapshot';
import { buildShareUrl, parseShareHash } from './lib/shareState';
import { SharedTrack } from './map/sharedTrack';
import { reloadAfterContextLoss } from './map/contextRecovery';
import { SnowLayers } from './snow/snowLayers';
import { onLongPress } from './map/longPress';
import { PointInfo } from './map/pointInfo';
import { MeteoPanel } from './weather/meteoPanel';
import { MeteoLayers } from './weather/meteoLayers';
import { MapFocus } from './weather/focus';
import { ROAD_LAYER_IDS } from './map/trails';
import { AvalancheLayer } from './avalanche/avalancheLayer';
import { SKITOUR_HIT_LAYERS } from './map/skitours';
import { SKITOUR_FR_HIT_LAYERS } from './map/skitourFr';
import { ALPINE_HIT_LAYERS } from './map/alpine';
import { COVERAGE_LAYER_ID } from './map/terrainCoverage';
import { elevationAt } from './weather/elevation';
import { SKITOURS_SOURCE_ID, skitoursSource } from './map/skitours';
import { SKITOUR_FR_SOURCE_ID, skitourFrSource } from './map/skitourFr';
import { CLUB_SKI_HIT_LAYERS, CLUB_SKI_SOURCE_ID, clubSkiSource } from './map/clubSki';
import { CLUB_SKI_ARCHIVE } from './config/clubSki';
import { C2C_ALPINE_ARCHIVE, C2C_SKITOURS_ARCHIVE, SKITOUR_FR_ARCHIVE } from './config/skitourFr';
import { ALPINE_LAYER_IDS, ALPINE_SOURCE_ID, alpineLayers, alpineSource } from './map/alpine';
import { SkitourCard } from './ui/skitourCard';
import { centerLine, centerShort, type TerrainInfo } from './ui/centerInfo';
import { Notices, StatsPanel } from './ui/feedback';
import { fmtMB, trackNetBytes } from './lib/netBytes';
import { CreditsControl } from './ui/credits';
import { drewAny } from './map/credits';
import { TN_DSM_REGION_ARCHIVES } from './config/demArchives';
import { fmt, h, svg } from './ui/dom';
import { StravaPanel } from './ui/stravaPanel';
import { StravaClient } from './strava/api';
import { StravaController } from './strava/controller';
import { STRAVA_LAYER_IDS } from './strava/layers';
import { IntervalsClient } from './intervals/api';
import { INTERVALS_DB, INTERVALS_IDS, IntervalsController } from './intervals/controller';
import type { IntervalsActivity } from './intervals/activities';
import { IntervalsPanel } from './ui/intervalsPanel';
import { MyActivitiesPanel } from './ui/myActivitiesPanel';
import { MY_TRACKS_IDS, MyActivitiesController } from './activities/controller';
import { IdbActivityStore, MemoryActivityStore } from './activities/store';
import { isImportable } from './activities/importer';

const fmtRes = fmt.res;

maplibregl.setWorkerUrl(workerUrl);
/** Dati scaricati (pannello delle misure): prima della mappa, per contare anche le prime richieste. */
const netBytes = trackNetBytes();
maplibregl.addProtocol('pmtiles', new PmtilesProtocol().tile);
/**
 * Sentieri OSM delle Alpi e di Lyngen dal Worker (R2); VITE_OSM_TRAILS_URL per provare un archivio locale in sviluppo.
 * Senza Worker restano i sentieri OpenFreeMap.
 */
const localTrails = import.meta.env.VITE_OSM_TRAILS_URL?.trim();
let osmTrailsUrl = (localTrails && new URL(localTrails, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/${OSM_TRAILS_ARCHIVE}.pmtiles` : undefined);
/** Itinerari di scialpinismo Camptocamp dal Worker (R2); VITE_C2C_SKITOURS_URL per un archivio locale in sviluppo. */
const localSkitours = import.meta.env.VITE_C2C_SKITOURS_URL?.trim();
let skitoursUrl = (localSkitours && new URL(localSkitours, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/${C2C_SKITOURS_ARCHIVE}.pmtiles` : undefined);
/** Tracce dei topo skitour.fr dal Worker (R2); VITE_SKITOUR_FR_URL per provare un archivio locale in sviluppo. */
const localSkitourFr = import.meta.env.VITE_SKITOUR_FR_URL?.trim();
/** Itinerari di alpinismo Camptocamp dal Worker (R2); VITE_C2C_ALPINE_URL per un archivio locale in sviluppo. */
const localAlpine = import.meta.env.VITE_C2C_ALPINE_URL?.trim();
let alpineUrl = (localAlpine && new URL(localAlpine, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/${C2C_ALPINE_ARCHIVE}.pmtiles` : undefined);
/** Nomi delle creste (OSM) dal Worker (R2, `ridges-alps.geojson`); VITE_RIDGES_URL per provare un file locale in sviluppo. */
const localRidges = import.meta.env.VITE_RIDGES_URL?.trim();
const ridgesUrl = (localRidges && new URL(localRidges, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/ridges-alps.geojson` : undefined);
let skitourFrUrl = (localSkitourFr && new URL(localSkitourFr, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/${SKITOUR_FR_ARCHIVE}.pmtiles` : undefined);
/** Itinerari dei club alpini: in sviluppo l'archivio locale (data/tiles), pubblicato dal Worker (R2). */
let clubSkiUrl = import.meta.env.DEV ? new URL(`/local-dem/${CLUB_SKI_ARCHIVE}.pmtiles`, location.href).href : WORKER_URL ? `${WORKER_URL}/dem/${CLUB_SKI_ARCHIVE}.pmtiles` : undefined;
registerPatProtocol();
registerWhiteMaskProtocol();
const cascadeTiles = registerCascadeProtocol((id) => IMAGERY.find((s) => s.id === id));
// Curve di livello calcolate nel browser dalle tessere Mapterhorn (maplibre-contour, in un worker).
const contoursUrl = setupContours(maplibregl as unknown as Parameters<typeof setupContours>[0]);

// ------------------------------------------------------------------ stato
interface AppState {
  imagerySet: string;
  terrain: TerrainMode;
  /** Ombreggiatura del rilievo sopra le foto (pulsante della luce: spenta o una delle tre luci). */
  hillshade: boolean;
  /** Da dove viene la luce quando l'ombreggiatura è accesa: sole da sud, torcia da nord-ovest, torcia dalla camera. */
  light: LightMode;
  /** Simulatore del sole acceso (data e ora non si salvano: all'avvio oggi, ora attuale). */
  sun: boolean;
  labels: boolean;
  /** Ultima scelta di foto (non "Solo rilievo"), a cui torna il pulsante terreno/foto. */
  photoSet: string;
  /** Strade e sentieri visibili, nello stile di `sport` (pulsante a tre stati: escursionismo, bici, spento). */
  trails: boolean;
  sport: Sport;
  /** Strade asfaltate: stesso pulsante dei sentieri (restano accese anche con la bici). */
  roads: boolean;
  /** Scialpinismo: piste e itinerari OSM, skitour.fr e Camptocamp, sopra qualunque mappa (interruttore a parte). */
  ski: boolean;
  /** Alpinismo: itinerari Camptocamp (punti e, dove esistono, tracce), sopra qualunque mappa. */
  alpine: boolean;
  contours: ContourMode;
  stats: boolean;
  /** Pendenze colorate sopra le foto (interruttore nella colonna a destra). */
  slope: boolean;
  slopePalette: string;
  /** Esposizione dei versanti: usa lo strato delle pendenze, quindi i due si escludono. */
  aspect: boolean;
  /** Neve e neve bagnata dal satellite, sul terreno. */
  snow: boolean;
  wetSnow: boolean;
  /** Zone del bollettino valanghe Euregio colorate sul terreno. */
  avalanche: boolean;
  /** Stazioni meteo in quota. */
  stations: boolean;
  /** Le mie attività Strava e importate. */
  /** Fonti accese di «Le mie attività». */
  sourceFile: boolean;
  sourceStrava: boolean;
  sourceIntervals: boolean;
  myTracks: boolean;
  myHeat: boolean;
}
const STORAGE_KEY = 'ae3d-state-v2';
const defaults: AppState = {
  imagerySet: 'recenti',
  photoSet: 'recenti',
  terrain: 'hd',
  hillshade: false,
  light: 'sun',
  sun: false,
  labels: true,
  trails: true,
  sport: 'hiking',
  roads: true,
  ski: false,
  alpine: false,
  contours: 'auto',
  stats: false,
  slope: false,
  slopePalette: DEFAULT_SLOPE_PALETTE,
  aspect: false,
  snow: false,
  wetSnow: false,
  avalanche: false,
  stations: false,
  sourceFile: true,
  sourceStrava: true,
  sourceIntervals: true,
  myTracks: true,
  myHeat: false,
};
/** Chi ha già uno stato salvato usava l'app: alla nuova versione gli si mostrano le novità. */
const returning = localStorage.getItem(STORAGE_KEY) !== null;
const state: AppState = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<AppState>;
    delete (saved as Record<string, unknown>).exaggeration; // controllo rimosso: rilievo sempre in scala reale
    const s = { ...defaults, ...saved };
    if (!IMAGERY_SETS.some((x) => x.id === s.imagerySet)) s.imagerySet = defaults.imagerySet;
    if (!IMAGERY_SETS.some((x) => x.id === s.photoSet) || s.photoSet === RELIEF_SET_ID) s.photoSet = s.imagerySet === RELIEF_SET_ID ? defaults.photoSet : s.imagerySet;
    // Fino al 2026-12-09 le strade andavano con i sentieri: chi li aveva spenti le ritrova spente.
    if (saved.roads === undefined && saved.trails === false) s.roads = false;
    // Fino al 2026-12-09 lo scialpinismo era una terza attività: ora è un interruttore a parte.
    if ((s.sport as string) === 'ski') s.ski = true;
    // Alpinismo e scialpinismo si escludono (2026-12-14): se lo stato salvato li ha entrambi, resta lo scialpinismo.
    if (s.ski && s.alpine) s.alpine = false;
    // Anche la bici è alternativa (2026-12-25).
    if (s.ski || s.alpine) s.sport = 'hiking';
    delete (s as Record<string, unknown>).routes;
    // Fino al 2026-12-30 Strava aveva interruttori propri.
    const old = s as AppState & { stravaTracks?: boolean; stravaHeat?: boolean };
    if (old.stravaTracks !== undefined) s.sourceStrava = legacyStravaOn(old);
    delete old.stravaTracks;
    delete old.stravaHeat;
    if (!SPORTS.some((x) => x.id === s.sport)) s.sport = defaults.sport;
    if (!SLOPE_PALETTES.some((p) => p.id === s.slopePalette)) s.slopePalette = defaults.slopePalette;
    // Fino al 2026-12-30 le curve erano un interruttore: acceso diventa «sempre», spento «automatiche».
    if (!['auto', 'on', 'off'].includes(s.contours)) s.contours = (s.contours as unknown) === true ? 'on' : 'auto';
    // Terreno automatico (2026-12-07): la vecchia scelta "solo Mapterhorn" diventa l'automatico.
    if (s.terrain !== 'dsm') s.terrain = 'hd';
    if (!LIGHT_MODES.includes(s.light)) s.light = defaults.light;
    return s;
  } catch {
    return { ...defaults };
  }
})();
// Link condiviso: terreno, strati e traccia stanno dopo «&» nell'hash. Si applicano allo stato di questa visita e si
// tolgono dall'indirizzo, prima che MapLibre lo legga. Un link incollato in una scheda già aperta la ricarica.
window.addEventListener('hashchange', () => {
  if (location.hash.includes('&')) location.reload();
});
// Nel sito, ritorno da un collegamento avviato dall'app: i parametri sono suoi, si tolgono subito e si riapre l'app.
const forApp = !canRecord() && isAppReturn(location.search);
if (forApp) {
  const back = appReturnUrl(location.search);
  history.replaceState(history.state, '', `${location.pathname}${location.hash}`);
  showBackToApp(back);
}
const shared = parseShareHash(location.hash);
if (shared.extra) {
  history.replaceState(history.state, '', `${location.pathname}${location.search}${shared.view}`);
  const x = shared.extra;
  if (IMAGERY_SETS.some((s) => s.id === x.set)) {
    state.imagerySet = x.set!;
    if (x.set !== RELIEF_SET_ID) state.photoSet = x.set!;
  }
  if (x.flags) {
    const { terrainDsm, contours, ...on } = x.flags;
    Object.assign(state, on, { terrain: terrainDsm ? 'dsm' : 'hd', contours: contours ? 'on' : 'auto' });
    if (state.ski && state.alpine) state.alpine = false;
    if (state.slope) state.aspect = false;
  }
  if (SPORTS.some((s) => s.id === x.sport)) state.sport = x.sport as Sport;
  if (state.ski || state.alpine) state.sport = 'hiking';
  if (LIGHT_MODES.includes(x.light as LightMode)) state.light = x.light as LightMode;
  if (SLOPE_PALETTES.some((s) => s.id === x.palette)) state.slopePalette = x.palette!;
}
// Fino al 2026-12-30 tracce e heatmap potevano essere accese insieme: restano le tracce.
if (state.myTracks) state.myHeat = false;
// Sentieri e strade hanno un solo pulsante (2026-12-26): uno stato o un link con uno solo dei due li accende entrambi.
if (state.sport === 'hiking') state.trails = state.roads = state.trails || state.roads;
/** Lo strato colorato delle pendenze è acceso (pendenze o esposizione) e con quale colorazione. */
const slopeShown = (): boolean => state.slope || state.aspect;
const shownPalette = (): string => (state.aspect ? ASPECT_PALETTE : state.slopePalette);
/** Mappa topografica (relief), ortofoto (photo) oppure ortofoto con l'ombreggiatura del rilievo (both). */
type ShadeMode = 'relief' | 'both' | 'photo';
/** Simulatore del sole: giorno e ora scelti (nel fuso Europe/Rome) e punto di cui si calcola il sole (centro della vista). */
let sunDay = todayCivil();
let sunMinutes = civilMinutes(new Date());
let sunAt: [number, number] = [11.1, 46.1];
/** Fuso del luogo del sole; l'ora della timeline è l'ora civile di quel luogo. */
let sunZone = timeZoneAt(46.1, 11.1);
/** L'utente ha scelto data o ora: allora non si riportano più all'«adesso» del luogo. */
let sunTouched = false;
/** Scelte prese in prestito (il meteo passa alla cartina): si salvano quelle dell'utente. */
let borrowed: Partial<AppState> | null = null;
const save = (): void => localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, ...borrowed }));
if (shared.extra?.sunDay && shared.extra.sunMinutes !== undefined) {
  sunDay = shared.extra.sunDay;
  sunMinutes = shared.extra.sunMinutes;
  sunTouched = true;
}
/** localStorage, se il browser lo concede (può lanciare un errore con i cookie bloccati). */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
/** Alta qualità: solo per la sessione (riapre sempre a risparmio di dati), si accende dopo una conferma. */
let highQuality = false;
const confirmHighQuality = (): Promise<boolean> =>
  confirmDialog({
    title: 'Migliorare la qualità?',
    body: [
      'Il terreno usa una griglia due volte più fitta e le foto lontane, verso l’orizzonte, restano più nitide.',
      'Servono più tessere: misurato sul Sella, circa 2,5 volte i dati (da 11 a 27 MB per la stessa vista) e un caricamento più lento. Consuma più batteria e più traffico dati.',
      'Resta attiva finché non la spegni o ricarichi la pagina.',
    ],
    confirm: 'Scarica e migliora',
  });
const currentSet = () => IMAGERY_SETS.find((s) => s.id === state.imagerySet) ?? IMAGERY_SETS[0];

// ------------------------------------------------------------------ interfaccia
const app = document.getElementById('app')!;
const notices = new Notices();

// ------------------------------------------------------------------ DEM HD
const { hd: dtm, dsm, extraAttribution: dtmExtra, dsmExtraAttribution: dsmExtra } = await createHdDem((label, id, err) => {
  console.warn('[dem]', id, err instanceof Error ? err.message : err);
  if (id === MAPTERHORN.id) notices.report('Mapterhorn', 'Il terreno può risultare piatto in quest’area.');
  else notices.report(label, 'Al suo posto si usa la fonte successiva (Mapterhorn).');
});
registerHdProtocol(dtm);
registerHdProtocol(dsm, DSM_PROTOCOL);
// Pendenze sempre derivate dal DTM, anche quando la mappa mostra il DSM.
const slopeTiles = new SlopeTiles(dtm);
registerSlopeProtocol(slopeTiles);
// Tempo significativo: pioggia o neve decise sulla quota del terreno (src/weather/phaseTiles.ts).
registerPhaseProtocol(dtm);
/** DEM HD della modalità attiva (statistiche e fonte al centro). */
const activeHd = () => (state.terrain === 'dsm' ? dsm : dtm);
// Ombre portate del sole dal DEM del terreno visualizzato (DTM o DSM).
const shadowTiles = new ShadowTiles(activeHd);
registerShadowProtocol(shadowTiles);
/** Attribuzioni aggiuntive del terreno HD: le stesse con e senza edifici, perché il cambio non ricostruisce le sorgenti. */
const demExtra = [...new Set([...dsmExtra, ...dtmExtra])];

// ------------------------------------------------------------------ mappa
const hasHash = /^#\d/.test(location.hash);
/** Senza indirizzo con inquadratura si riapre dove si era rimasti (salvata a ogni spostamento), altrimenti dal luogo iniziale. */
const lastView = hasHash ? null : parseLastView(browserStorage()?.getItem(LAST_VIEW_KEY) ?? null);
const startView = lastView ?? { center: START_PLACE.center, zoom: START_PLACE.zoom, pitch: START_PLACE.pitch, bearing: START_PLACE.bearing };
/** Titolo vuoto: luogo non ancora riconosciuto o sconosciuto (meglio niente che un nome sbagliato). */
const NO_LOCALITY = { name: '', meta: '' };

const map = new maplibregl.Map({
  container: 'map',
  style: styleNow(),
  ...startView,
  maxPitch: 85,
  hash: true,
  // Attribuzioni proprie (solo le fonti nella vista, riga breve + elenco completo): CreditsControl.
  attributionControl: false,
});
if (!hasHash) map.jumpTo(startView);
map.on('webglcontextrestored', () => void reloadAfterContextLoss());
map.on('moveend', () => {
  const c = map.getCenter();
  browserStorage()?.setItem(LAST_VIEW_KEY, JSON.stringify({ center: [+c.lng.toFixed(5), +c.lat.toFixed(5)], zoom: +map.getZoom().toFixed(2), pitch: +map.getPitch().toFixed(1), bearing: +map.getBearing().toFixed(1) }));
});
// Rotazione col mouse (tasto destro o Ctrl + sinistro) attorno al punto del terreno sotto il cursore,
// come in Google Earth: il punto resta fermo sullo schermo e il verso di rotazione non dipende da
// dove si clicca (con 'center' MapLibre gira attorno al centro e inverte il verso sopra/sotto di esso).
map.dragRotate.enable({ around: 'pointer' });
// Prima le attribuzioni: nei riquadri in basso MapLibre impila i controlli aggiunti dopo sopra i precedenti.
// Il terreno HD cita Bolzano e Trento solo quando la vista tocca le loro province.
const TN_BOUNDS = TN_DSM_REGION_ARCHIVES.reduce<[number, number, number, number]>(
  (b, a) => [Math.min(b[0], a.bbox[0]), Math.min(b[1], a.bbox[1]), Math.max(b[2], a.bbox[2]), Math.max(b[3], a.bbox[3])],
  [180, 90, -180, -90],
);
const credits = new CreditsControl(
    [SEARCH.attribution],
    [
      { test: /Bolzano/, bounds: [...HD_DEM.bz05.bounds] as [number, number, number, number] },
      { test: /Trento/, bounds: TN_BOUNDS },
      { test: /Kartverket/, bounds: [...LYNGEN_BOUNDS] as [number, number, number, number] },
    ],
    // Citate solo le fonti che si vedono. Foto a cascata: se qualche tessera a schermo ne mostra i pixel (con Bolzano
    // sopra, niente Esri). Terreno HD: se qualche tessera del terreno a schermo ha pixel di quello strato (con il
    // LiDAR della Provincia, niente Mapterhorn).
    (m, c) => {
      if (c.type === 'raster-dem') {
        if (state.terrain !== 'hd' && state.terrain !== 'dsm') return undefined;
        const tiles = m.terrain?.tileManager.getRenderableTiles() ?? [];
        const used = new Set<string>();
        let known = false;
        for (const t of tiles) {
          const { z, x, y } = t.tileID.canonical;
          const layers = activeHd().layersIn(z, x, y);
          if (!layers) continue;
          known = true;
          for (const l of layers) used.add(demLayerAttribution(l.id));
        }
        return known ? used.has(c.attribution ?? '') : undefined;
      }
      const s = IMAGERY.find((i) => i.id === c.id);
      if (!s || !isCascaded(s)) return undefined;
      const tiles = m.coveringTiles({ tileSize: s.tileSize, minzoom: s.minzoom ?? 0, maxzoom: s.maxzoom, roundZoom: true });
      return drewAny(tiles.map((t) => t.canonical), (z, x, y) => cascadeTiles.drew(c.id, z, x, y));
    },
);
map.addControl(credits, 'bottom-right');
registerTopoImages(map);
map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-right');

const t0 = performance.now();
let firstIdleMs: number | null = null;

// Cronologia dei luoghi: solo nel browser; alla prima apertura sono i luoghi del prototipo.
const placeHistory = new PlaceHistory(browserStorage(), PLACES.map(entryFromPlace));
const title = new PlaceTitle(
  {
    onPick: (p) => flyToPlace(p),
    search: (q, signal) => searchPlaces(q, map.getCenter().toArray() as [number, number], signal),
    searchOnSubmit: (q, signal) => searchNominatim(q, map.getCenter().toArray() as [number, number], signal),
  },
  placeHistory,
);
// Il luogo di partenza solo se la vista è proprio quella; con un link a un'altra zona il titolo resta vuoto
// finché non arrivano i nomi della vista (aggiornamento a fine caricamento).
title.set(hasHash || lastView ? NO_LOCALITY : placeLocality(START_PLACE));

const rail = new ControlRail(
  {
    resetNorth: () => map.easeTo({ bearing: 0, duration: 500 }),
    locate: () => myLocation.toggle(),
    share: () => showShareChooser({ view: () => shareView(), live: recorder ? () => recorder?.shareLive() : undefined }),
  },
);

const myLocation = new MyLocation(
  map,
  (s) => rail.setLocate(s),
  (msg) => notices.message('posizione', `Posizione: ${msg}`),
);

/** Scialpinismo e alpinismo escludono la bici: si torna ai sentieri a piedi. */
function leaveBike(): void {
  if (state.sport !== 'mtb') return;
  state.sport = 'hiking';
  sheet.setCardChecked('bike', false);
  state.trails = state.roads;
}
/** Foto scelta, dal pannello Livelli o dalla vista inverno. */
function chooseImagery(id: string): void {
  state.imagerySet = id;
  if (id !== RELIEF_SET_ID) state.photoSet = id;
  save();
  syncShadeButtons();
  applyImageryVisibility();
  refreshDated(true);
  scheduleInfo();
}
const stats = new StatsPanel(state.stats, () => {
  state.stats = false;
  save();
  stats.setVisible(false);
  menu.setStats(false);
});
const sheet = new LayersSheet(
  { imagerySet: state.imagerySet },
  {
    onImagerySet: (id) => chooseImagery(id),
    onS2Date: (d) => applyS2Date(d),
    onSeasonDate: (d) => applySeasonDate(d),
    terrain: {
      // Bici, scialpinismo e alpinismo si escludono: accenderne uno spegne gli altri.
      bike: state.trails && state.sport === 'mtb',
      onBike: (on) => {
        // Spenta la bici tornano i sentieri a piedi, se il pulsante «Sentieri e strade» è acceso.
        state.sport = on ? 'mtb' : 'hiking';
        state.trails = on || state.roads;
        if (on) {
          state.ski = false;
          sheet.setCardChecked('ski', false);
          if (state.alpine) {
            state.alpine = false;
            sheet.setCardChecked('alpine', false);
            applyAlpine();
          }
        }
        save();
        applyTrails();
      },
      alpine: state.alpine,
      ski: state.ski,
      onAlpine: (on) => {
        state.alpine = on;
        if (on) leaveBike();
        const turnedOffSki = on && state.ski;
        if (turnedOffSki) {
          state.ski = false;
          sheet.setCardChecked('ski', false);
        }
        save();
        applyAlpine();
        if (turnedOffSki || on) applyTrails();
      },
      onSki: (on) => {
        state.ski = on;
        if (on) leaveBike();
        if (on && state.alpine) {
          state.alpine = false;
          sheet.setCardChecked('alpine', false);
          applyAlpine();
        }
        save();
        applyTrails();
      },
      contours: state.contours,
      slope: state.slope,
      onContours: (mode) => {
        state.contours = mode;
        save();
        applyTopoLook(map, state.imagerySet === RELIEF_SET_ID, slopeShown(), state.light, mode);
      },
      onSlope: (on) => {
        state.slope = on;
        if (on && state.aspect) {
          state.aspect = false;
          sheet.setCardChecked('aspect', false);
        }
        save();
        applySlopePalette();
        applySlope();
        syncShadeButtons();
      },
      aspect: state.aspect,
      onAspect: (on) => {
        state.aspect = on;
        if (on && state.slope) {
          state.slope = false;
          sheet.setCardChecked('slope', false);
        }
        save();
        applySlopePalette();
        applySlope();
        syncShadeButtons();
      },
      sun: state.sun,
      snow: state.snow,
      wetSnow: state.wetSnow,
      onSnow: (on) => {
        state.snow = on;
        save();
        snowLayers.setOn('snow', on);
      },
      onWetSnow: (on) => {
        state.wetSnow = on;
        save();
        snowLayers.setOn('wet', on);
      },
      // Senza attività la scheda è spenta: il primo tocco la accende e apre il pannello per importarle.
      myTracks: false,
      myHeat: state.myHeat,
      // Accendendole si apre anche il pannello; spegnendole, si spengono e basta.
      onMyTracks: (on) => {
        setMyShow('tracks', on);
        if (!on) return;
        sheet.setOpen(false);
        myActivities.openPanel();
      },
      onMyHeat: (on) => setMyShow('heat', on),
      stations: state.stations,
      onStations: (on) => {
        state.stations = on;
        save();
        stationsLayer.setOn(on);
      },
      avalanche: state.avalanche,
      onAvalanche: (on) => {
        state.avalanche = on;
        save();
        avalancheLayer.setOn(on);
      },
      onSun: (on) => {
        state.sun = on;
        save();
        if (on && window.matchMedia('(max-width: 760px)').matches) sheet.setOpen(false); // sul telefono la timeline prende il posto di Livelli
        applySun();
      },
    },
    onOpen: () => {
      menu.setOpen(false);
      meteo.close();
    },
    covers,
    preview: { key: previewKey, draw: drawSetPreview },
  },
);
// In automatico la scheda delle curve è accesa solo quando le curve ci sono davvero (cartina, da vicino).
function syncContourCard(): void {
  sheet.setContoursShown(state.imagerySet === RELIEF_SET_ID && map.getZoom() >= TOPO_CONTOUR_ZOOM);
}
map.on('zoom', syncContourCard);
map.on('styledata', syncContourCard);
syncContourCard();
// Menu in alto a sinistra, prima della ricerca: attività personali, uso offline, qualità e misure, strumenti di sviluppo, collegamenti.
const menu = new MenuSheet(
  { stats: state.stats, quality: highQuality },
  {
    onStats: (on) => {
      state.stats = on;
      save();
      stats.setVisible(on);
      updateStats();
    },
    onQuality: async (on) => {
      if (on && !(await confirmHighQuality())) return false;
      highQuality = on;
      rebuildStyle();
      return true;
    },
    onOpen: () => {
      sheet.setOpen(false);
      meteo.close();
      void offline.refresh();
    },
  },
);
// Colonna a destra come la pila degli strati: in alto quelli disegnati sopra, in basso la base. Primo gruppo, sopra la
// mappa: nomi, sentieri a piedi e strade (bici, alpinismo e scialpinismo stanno in Livelli). Secondo, il terreno: pendenze, curve di
// livello, rilievo di edifici e alberi e in fondo la base (terreno/foto). Alta qualità nel Menu in alto a sinistra.
rail.addToggles([
  {
    label: 'Nomi di cime, paesi e strade',
    icon: ICON.label,
    on: state.labels,
    onChange: (on) => {
      state.labels = on;
      save();
      for (const id of LABEL_LAYER_IDS) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    },
  },
  {
    // Sentieri a piedi, forestali, impianti a fune e strade; i percorsi per la bici stanno in Livelli («Itinerari»):
    // con la bici accesa il pulsante agisce solo sulle strade, senza toglierla.
    label: 'Sentieri, strade e piste da sci (con forestali e impianti a fune)',
    icon: ICON.signpost,
    on: state.roads,
    onChange: (on) => {
      state.roads = on;
      if (state.sport === 'hiking') state.trails = on;
      save();
      applyTrails();
    },
  },
]);
const railButtons = rail.addToggles([
  {
    // Un solo pulsante: acceso con l'ortofoto (icona foto), spento con la sola cartina topografica (icona cartina).
    kind: 'cycle',
    className: 'view-btn',
    icon: ICON.view,
    modes: [
      { id: 'photo', label: 'Ortofoto' },
      { id: 'off', label: 'Cartina topografica' },
    ],
    value: shadeMode() === 'relief' ? 'off' : 'photo',
    onChange: (mode) => setShadeMode(mode === 'off' ? 'relief' : state.hillshade ? 'both' : 'photo'),
  },
  {
    label: 'Edifici e alberi in rilievo (dove c’è il modello di superficie)',
    icon: ICON.surface,
    on: state.terrain === 'dsm',
    onChange: (on) => {
      const mode: TerrainMode = on ? 'dsm' : 'hd';
      state.terrain = mode;
      // Sul telefono il nome del pulsante non si vede: lo dice un avviso.
      notices.message('rilievo', on ? 'Edifici e alberi in rilievo (dove c’è il modello di superficie)' : 'Solo terreno, senza edifici e alberi', 4000);
      save();
      // Stesse sorgenti, altro protocollo: MapLibre ricarica le tessere e mostra le vecchie finché le nuove
      // non sono pronte, una alla volta. (Con il diff dello stile MapLibre 6.21 teneva il terreno della sorgente
      // precedente e mescolava i due DEM, misurato 2026-12-06: per questo prima si ricostruiva lo stile.)
      setHdProtocol(mode === 'dsm' ? DSM_PROTOCOL : HD_PROTOCOL);
      shadowTiles.clear(); // le ombre si calcolano dal terreno visualizzato
      if (state.sun) applySun();
      if (on) syncSwissDsmHint();
    },
  },
]);
/** Pulsanti luce, ortofoto e cartina (questi due si escludono): si aggiornano anche quando si sceglie una foto nel pannello Livelli. */
const [viewButton, treeButton] = railButtons.slice(-2);
/** Luce dell'ombreggiatura, sotto la bussola: spenta → sole da sud → torcia dalla camera (dall'alto a sinistra, ruota con la vista). Sulla cartina è fissa da nord-ovest e non si cambia. */
const LIGHT_BUTTON_MODES = [
  { id: 'off', label: 'Luce spenta' },
  { id: 'sun', label: 'Luce da sud (sole)' },
  { id: 'camera', label: 'Luce dalla camera (torcia dall’alto a sinistra dello schermo, ruota con la vista)' },
];
// Con le pendenze accese l'ombreggiatura dà il rilievo ai colori: la luce non si spegne (resta la scelta sole/camera).
const lightId = (): string => (state.hillshade || slopeShown() ? state.light : 'off');
const lightButton = rail.addCompassCycle({
  kind: 'cycle',
  className: 'light-btn',
  icon: ICON.light,
  modes: LIGHT_BUTTON_MODES,
  // Sulla cartina la luce è sempre da nord-ovest e il pulsante non si può cambiare.
  shown: [
    { id: 'nw', label: 'Luce da nord-ovest, come le carte (sulla cartina è fissa)' },
    { id: 'sim', label: 'La luce segue il sole del simulatore' },
  ],
  value: lightId(),
  skip: (id) => id === 'off' && slopeShown(),
  onChange: (mode) => {
    state.hillshade = mode !== 'off';
    if (mode !== 'off') state.light = mode as LightMode;
    save();
    applyHillshade();
    applyLight(map, state.imagerySet === RELIEF_SET_ID, state.light);
  },
});
function syncShadeButtons(): void {
  const mode = shadeMode();
  // Senza ortofoto (cartina) l'ombreggiatura è sempre accesa, da nord-ovest, e con il simulatore del sole segue il sole:
  // in entrambi i casi il pulsante lo mostra e non si può cliccare.
  setCycleMode(lightButton, state.sun ? 'sim' : mode === 'relief' ? 'nw' : lightId());
  lightButton.disabled = mode === 'relief' || state.sun;
  setCycleMode(viewButton, mode === 'relief' ? 'off' : 'photo');
}

/** Edifici e alberi: il pulsante c'è solo dove esiste un DSM (Trentino, Alto Adige e Svizzera) nella vista. */
const DSM_AREAS: [number, number, number, number][] = [...TN_DSM_REGION_ARCHIVES.map((a) => a.bbox), [...HD_DEM.bz05.bounds] as [number, number, number, number], SWISS_BOUNDS];
function syncTreeButton(): void {
  const b = map.getBounds();
  treeButton.hidden = !DSM_AREAS.some(([w, s, e, n]) => b.getWest() <= e && b.getEast() >= w && b.getSouth() <= n && b.getNorth() >= s);
}
syncTreeButton();
map.on('moveend', syncTreeButton);

/** In Svizzera il DSM c'è solo da z14 (file da 16 MB a km²): più lontano si vede il terreno nudo e sembra che non funzioni. */
// Solo quando si accende il pulsante: a ogni spostamento sembrava un errore.
function syncSwissDsmHint(): void {
  if (map.getZoom() >= 14) return;
  const c = map.getCenter();
  const [w, s, e, n] = SWISS_BOUNDS;
  const swiss = c.lng >= w && c.lng <= e && c.lat >= s && c.lat <= n;
  const covered = [...TN_DSM_REGION_ARCHIVES.map((a) => a.bbox), [...HD_DEM.bz05.bounds] as [number, number, number, number]].some(([bw, bs, be, bn]) => c.lng >= bw && c.lng <= be && c.lat >= bs && c.lat <= bn);
  if (swiss && !covered) notices.message('dsm-ch', 'Edifici e alberi in Svizzera: avvicinati (zoom 14 o più) per vedere il modello di superficie.', 6000);
}

// "Scarica questa zona": l'area dello schermo vista dall'alto, allargata del 50%.
const downloadEnv: DownloadEnv = { hd: (p) => (p === HD_PROTOCOL ? dtm : p === DSM_PROTOCOL ? dsm : undefined), cascade: cascadeTiles };
const zoneDownloader: ZoneDownloader = {
  zoomChoices() {
    const z = map.getZoom();
    const lat = map.getCenter().lat;
    const from = Math.max(10, Math.floor(z));
    const def = Math.min(17, Math.max(13, Math.floor(z) + 2));
    return Array.from({ length: 18 - from + 1 }, (_, i) => from + i).map((n) => ({
      z: n,
      label: `Zoom ${n} · circa ${fmt.res(groundPixelM(n, 512, lat))} per pixel`,
      selected: n === Math.max(def, from),
    }));
  },
  plan(mapZoom) {
    const c = map.getCenter();
    const canvas = map.getCanvas();
    const box = viewFootprint([c.lng, c.lat], map.getZoom(), canvas.clientWidth, canvas.clientHeight);
    return planDownload(map, box, mapZoom, downloadEnv);
  },
  run: (plan, signal, onProgress) => runDownload(plan, downloadEnv, signal, onProgress),
  placeName: () => title.placeName,
  // Miniatura della vista: la tela WebGL si legge solo subito dopo un disegno, quindi si aspetta il prossimo 'render'.
  preview: () =>
    new Promise((resolve) => {
      const done = (v: string | null) => {
        clearTimeout(timer);
        map.off('render', onRender);
        resolve(v);
      };
      const onRender = () => {
        try {
          const c = map.getCanvas();
          const out = document.createElement('canvas');
          out.width = 192;
          out.height = Math.max(1, Math.round((192 * c.height) / c.width));
          out.getContext('2d')!.drawImage(c, 0, 0, out.width, out.height);
          done(out.toDataURL('image/jpeg', 0.7));
        } catch {
          done(null);
        }
      };
      const timer = setTimeout(() => done(null), 1500);
      map.on('render', onRender);
      map.triggerRepaint();
    }),
};
const offline = new OfflinePanel(zoneDownloader, (zone) => {
  menu.setOpen(false);
  const [w, s, e, n] = zone.box;
  map.fitBounds([[w, s], [e, n]], { pitch: Math.min(map.getPitch(), 50), duration: 1500 });
  if (zone.track) sharedTrack.show(zone.track.coords, zone.track.name, { kind: 'Area salvata', source: zone.track.source });
});
// I pannelli si escludono: una scheda sulla mappa che si apre chiude Livelli, Menu e meteo (e viceversa: con Livelli o
// Menu aperti la scheda è nascosta, e torna alla chiusura senza perdere traccia o itinerario scelto).
function closeSheets(): void {
  sheet.setOpen(false);
  menu.setOpen(false);
}
document.addEventListener(CARD_OPEN_EVENT, () => {
  closeSheets();
  meteo.close();
  recorder?.setOpen(false);
});
// Numero e fonti arrivano dal controllore: le etichette si disegnano prima che esista.
let myCount = 0;
let sourceChoices: () => { id: SourceId; label: string; on: boolean }[] = () => [];
const chips = routeChips(sheet.root, (card) => sheet.switchOff(card), {
  count: () => myCount,
  // Con Livelli o Menu aperti la scheda è nascosta: si chiudono loro e la si mostra.
  toggleList: () => {
    if (!sheet.isOpen && !menu.isOpen) return myActivities.togglePanel();
    closeSheets();
    myActivities.openPanel();
  },
  sources: () => sourceChoices(),
  toggleSource: (id, on) => setSource(id, on),
});
// Strava: token e copia solo nel browser; scambio del codice tramite il Worker (secret).
const stravaPanel = new StravaPanel({
  connect: () => strava.connect(),
  refresh: () => void strava.sync(),
  disconnect: () => void strava.disconnect(),
});
menu.addSection(stravaPanel.root);
// Nell'app il login passa dal browser del telefono e l'app può essere chiusa nel frattempo: lo stato va conservato.
const loginStore = canRecord() ? localStorage : sessionStorage;
const strava: StravaController = new StravaController({
  map,
  panel: stravaPanel,
  client: new StravaClient({ workerUrl: WORKER_URL, store: localStorage }),
  store: localStorage,
  session: loginStore,
  show: { tracks: state.myTracks && state.sourceStrava, heat: state.myHeat && state.sourceStrava },
  // Sopra foto e sentieri, sotto i nomi.
  beforeLayer: () => LABEL_LAYER_IDS.find((id) => map.getLayer(id)),
  onShare: () => shareView(),
  onList: (current) => myActivities.openPanel(rowId('strava', current)),
  onChange: () => myActivities.render(),
  onLogin: () => menu.setOpen(true),
});
map.on('style.load', () => strava.applyToStyle());
// Intervals.icu: tutto fra questo browser e il servizio (OAuth con PKCE, senza Worker); caricamento solo dopo conferma.
const intervalsPanel = new IntervalsPanel({
  connect: (upload) => void intervals.connect(upload),
  refresh: () => void intervals.sync(),
  disconnect: () => void intervals.disconnect(),
  upload: (files) => {
    closeSheets();
    myActivities.openPanel();
    importMine(files);
  },
  stopUpload: () => intervals.stopUpload(),
});
menu.addSection(intervalsPanel.root);
const intervals: IntervalsController = new IntervalsController({
  map,
  panel: intervalsPanel,
  client: new IntervalsClient({ store: localStorage, session: loginStore }),
  store: typeof indexedDB === 'undefined' ? new MemoryActivityStore<IntervalsActivity>() : new IdbActivityStore<IntervalsActivity>(indexedDB, INTERVALS_DB),
  settings: localStorage,
  show: { tracks: state.myTracks && state.sourceIntervals, heat: state.myHeat && state.sourceIntervals },
  beforeLayer: () => LABEL_LAYER_IDS.find((id) => map.getLayer(id)),
  confirm: confirmDialog,
  onShare: () => shareView(),
  onList: (current) => myActivities.openPanel(rowId('intervals', current)),
  onChange: () => myActivities.render(),
  onAttention: () => menu.setOpen(true),
});
map.on('style.load', () => intervals.applyToStyle());
const linkedSources: Record<LinkedId, StravaController | IntervalsController> = { strava, intervals };
/** Importa i file; chi importa vuole vedere le tracce, anche se le aveva spente. */
function importMine(files: File[]): void {
  setSource('file', true);
  setMyShow('tracks', true);
  sheet.setCardChecked('tracks', true);
  void myActivities.import(files);
}
function setSource(source: SourceId, on: boolean): void {
  if (source === 'file') state.sourceFile = on;
  else if (source === 'strava') state.sourceStrava = on;
  else state.sourceIntervals = on;
  save();
  myActivities.setSource(source, on);
}
// Le mie attività: elenco di tutte le fonti in un solo pannello. I file sono letti nel browser (Web Worker), salvati in IndexedDB, mai inviati.
const myPanel = new MyActivitiesPanel(
  {
    import: importMine,
    fit: () => myActivities.fit(),
    clear: () => void myActivities.clear(),
    show: (id) => myActivities.show(id),
    remove: (id) => void myActivities.remove(id),
    filter: (category) => myActivities.filter(category),
    toggleSource: (id, on) => setSource(id, on),
  },
);
/** Tracce e heatmap accese o spente da Livelli (o dalle etichette in basso). */
function setMyShow(key: 'tracks' | 'heat', on: boolean): void {
  if (key === 'tracks') state.myTracks = on;
  else state.myHeat = on;
  // Tracce e heatmap si escludono: accendere l'una spegne l'altra.
  if (on) {
    if (key === 'tracks') state.myHeat = false;
    else state.myTracks = false;
    sheet.setCardChecked(key === 'tracks' ? 'heat' : 'tracks', false);
  }
  save();
  const show = { tracks: state.myTracks, heat: state.myHeat };
  myActivities.setShow(show);
  // Heatmap senza attività: non c'è nulla da vedere, si apre il pannello per importarle.
  if (key === 'heat' && on && !myActivities.count) {
    sheet.setOpen(false);
    myActivities.openPanel();
  }
}
const myActivities = new MyActivitiesController({
  map,
  panel: myPanel,
  store: typeof indexedDB === 'undefined' ? new MemoryActivityStore() : new IdbActivityStore(),
  show: { tracks: state.myTracks, heat: state.myHeat },
  sources: { file: state.sourceFile, strava: state.sourceStrava, intervals: state.sourceIntervals },
  linked: linkedSources,
  onImported: (files, uploads) => void intervals.offerUpload(files, uploads),
  onShare: () => shareView(),
  onChange: () => {
    if (myCount !== myActivities.count) {
      myCount = myActivities.count;
      sheet.setCardChecked('tracks', state.myTracks && myCount > 0);
    }
    chips.redraw();
  },
  beforeLayer: () => [...STRAVA_LAYER_IDS, ...INTERVALS_IDS.all, ...LABEL_LAYER_IDS].find((id) => map.getLayer(id)),
  confirm: confirmDialog,
});
sourceChoices = () => myActivities.choices;
map.on('style.load', () => myActivities.applyToStyle());
void myActivities.init();
// Trascinare i file sulla mappa li importa (solo se ce n'è almeno uno riconosciuto).
const mapEl = map.getContainer();
mapEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
mapEl.addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files ?? [])].filter((f) => isImportable(f.name));
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  if (!files.length) return;
  // Pannello aperto, per vedere avanzamento ed esito.
  myActivities.openPanel();
  importMine(files);
});
menu.addSection(offline.root);
map.on('moveend', () => offline.viewChanged());
// Elenco delle fotografie: solo i set con immagini nell'area guardata (impronta vicino al centro: con la
// camera inclinata i bordi della mappa arrivano all'orizzonte).
const updateSheetView = (): void => {
  const c = map.getCenter();
  const canvas = map.getCanvas();
  sheet.setView(viewFootprint([c.lng, c.lat], map.getZoom(), canvas.clientWidth, canvas.clientHeight, 1), [c.lng, c.lat]);
};
map.on('moveend', updateSheetView);
updateSheetView();
void registerServiceWorker();
announceRelease(__APP_VERSION__, returning, __APP_REPO__);
// Alla prima visita, il benvenuto; non a chi apre la diretta di qualcuno o usa l'app Android.
if (!returning && !liveIdFrom(location.search) && !canRecord() && !forApp) showWelcome();
// L'app Android si aggiorna installando un APK nuovo, non da qui, e non si «installa» dal browser.
if (canRecord()) watchApkUpdates(__APP_VERSION__);
else if (import.meta.env.PROD) watchUpdates(__APP_COMMIT__, import.meta.env.BASE_URL);
if (!canRecord()) offerInstall();
// Legenda delle pendenze accanto a Livelli, visibile solo con lo strato acceso.
const slopeLegend = new SlopeLegend(state.slopePalette, (id) => {
  state.slopePalette = id;
  save();
  applySlopePalette();
});
slopeLegend.setVisible(state.slope);
slopeLegend.root.append(legendClose('le pendenze', () => sheet.switchOff('slope')));
const aspectLegend = h('section', { class: 'snow-legend aspect-legend', 'aria-label': 'Esposizione', hidden: !state.aspect }, [
  svg(aspectRose()),
  h('div', {}, [h('strong', {}, ['Esposizione dei versanti']), h('span', { class: 'snow-detail' }, [`Dove scende il pendio, oltre ${ASPECT_MIN_SLOPE}°`])]),
  legendClose('l’esposizione', () => sheet.switchOff('aspect')),
]);

// Il sole disegnato nel cielo, dove cade la sua direzione nella vista (visibile solo se la camera lo inquadra).
const sunDisc = h('div', { class: 'sun-disc', 'aria-hidden': 'true', hidden: true });
map.getContainer().append(sunDisc);
/** Area utile del segno del sole: a destra c'è la colonna dei pulsanti, in basso la fascia inferiore. */
const SUN_MARGINS = { left: 30, right: 110, top: 40, bottom: 120 };
function placeSunDisc(): void {
  if (!state.sun) {
    sunDisc.hidden = true;
    return;
  }
  const { azimuth, altitude } = sunNow();
  const c = map.getCanvas();
  const s = projectSun(azimuth, altitude, map.getBearing(), map.getPitch(), map.getVerticalFieldOfView(), c.clientWidth, c.clientHeight);
  sunDisc.hidden = altitude <= 0;
  if (sunDisc.hidden) return;
  const m = sunMarker(s, c.clientWidth, c.clientHeight, SUN_MARGINS);
  sunDisc.classList.toggle('edge', m.clamped);
  sunDisc.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
  if (m.clamped) sunDisc.style.setProperty('--sun-dir', `${m.angle}rad`);
}
map.on('move', placeSunDisc);
map.on('resize', placeSunDisc);

const sunBar = new SunBar(sunDay, sunMinutes, {
  onChange: (day, minutes) => {
    sunDay = day;
    sunMinutes = minutes;
    sunTouched = true;
    applySun();
  },
  ready: () => map.isSourceLoaded(SHADOW_SOURCE_ID),
  onClose: () => {
    state.sun = false;
    save();
    sheet.setSunChecked(false);
    applySun();
  },
});
sunBar.setVisible(state.sun);

app.append(
  h('div', { class: 'top-left' }, [h('div', { class: 'top-row' }, [menu.root, title.root]), notices.root]),
  rail.root,
  h('div', { class: 'bottom' }, [h('div', { class: 'bottom-tools' }, [sheet.root, chips.root, slopeLegend.root, aspectLegend, sunBar.root])]),
  stats.root,
);

// ------------------------------------------------------------------ Sentinel-2 del giorno
/** Data scelta (null finché il catalogo non risponde: il layer resta nascosto). */
let s2Date: S2Date | null = null;
let s2Dates: S2Date[] = [];
let s2QueryAt: [number, number] | null = null;
/** Stagioni: giorno migliore di ogni mese, dove è stato cercato e il mese scelto (si tiene spostando la vista). */
let seasons: MonthBest[] = [];
let seasonsAt: [number, number] | null = null;
let seasonMonth: string | null = null;

/**
 * Stile corrente. Ricostruito da zero ai cambi di terreno o qualità: con il diff MapLibre 6.21 tiene il
 * terreno della sorgente precedente e mescola tessere dei due DEM (misurato 2026-12-06: quote sbagliate
 * fino a +170 m finché non si ricarica).
 */
function styleNow(): maplibregl.StyleSpecification {
  return buildStyle({
    terrain: state.terrain,
    imagerySet: currentSet(),
    hillshade: hillshadeOn(),
    labels: state.labels,
    trails: state.trails,
    ski: state.ski,
    roads: state.roads,
    osmTrailsUrl,
    sport: state.sport,
    skitoursUrl,
    skitourFrUrl,
    clubSkiUrl,
    ridgesUrl,
    alpineUrl,
    alpine: state.alpine,
    contours: { url: contoursUrl, visible: state.contours === 'on' },
    extraDemAttribution: demExtra,
    highQuality,
    slope: { visible: slopeShown(), palette: shownPalette() },
    sun: { visible: state.sun, ...sunNow() },
  });
}

/** Tutti gli id possibili degli strati di strade e sentieri (entrambe le attività, con e senza archivio). */
const ALL_TRAIL_IDS = new Set(SPORTS.flatMap((sp) => [true, false].flatMap((osm) => trailStack(true, sp.id, osm, true, true, true, true, true).map((l) => l.id))));

/** Le piste da sci: sempre sulla cartina, sulle foto insieme a strade e sentieri. */
const pistesShown = (): boolean => state.roads || state.imagerySet === RELIEF_SET_ID;

/** Sostituisce strade e sentieri (attività o interruttore cambiati) senza ricostruire lo stile. */
function applyTrails(): void {
  for (const id of ALL_TRAIL_IDS) if (map.getLayer(id)) map.removeLayer(id);
  // Sotto le attività (importate e Strava) e i nomi.
  const before = [...MY_TRACKS_IDS.all, ...STRAVA_LAYER_IDS, ...INTERVALS_IDS.all, ...LABEL_LAYER_IDS].find((id) => map.getLayer(id));
  // Gli archivi degli itinerari si aprono solo la prima volta che si accende lo scialpinismo.
  if (state.ski && skitoursUrl && !map.getSource(SKITOURS_SOURCE_ID)) map.addSource(SKITOURS_SOURCE_ID, skitoursSource(skitoursUrl));
  if (state.ski && skitourFrUrl && !map.getSource(SKITOUR_FR_SOURCE_ID)) map.addSource(SKITOUR_FR_SOURCE_ID, skitourFrSource(skitourFrUrl));
  if (state.ski && clubSkiUrl && !map.getSource(CLUB_SKI_SOURCE_ID)) map.addSource(CLUB_SKI_SOURCE_ID, clubSkiSource(clubSkiUrl));
  const skitours = Boolean(skitoursUrl && map.getSource(SKITOURS_SOURCE_ID));
  const skitourFr = Boolean(skitourFrUrl && map.getSource(SKITOUR_FR_SOURCE_ID));
  for (const l of trailStack(state.trails, state.sport, Boolean(osmTrailsUrl && map.getSource(OSM_TRAILS_SOURCE_ID)), skitours, skitourFr, state.ski, state.roads, Boolean(clubSkiUrl && map.getSource(CLUB_SKI_SOURCE_ID)), pistesShown())) map.addLayer(l, before);
  // Gli strati nuovi hanno lo stile da foto: si salvano di nuovo e si rimette quello della mappa topografica se serve.
  forgetTopoPaint(ALL_TRAIL_IDS);
  applyTopoLook(map, state.imagerySet === RELIEF_SET_ID, slopeShown(), state.light, state.contours);
}

/** Accende o spegne gli itinerari di alpinismo; l'archivio si apre solo la prima volta. */
function applyAlpine(): void {
  if (state.alpine && alpineUrl && !map.getSource(ALPINE_SOURCE_ID)) {
    map.addSource(ALPINE_SOURCE_ID, alpineSource(alpineUrl));
    const before = [...MY_TRACKS_IDS.all, ...STRAVA_LAYER_IDS, ...INTERVALS_IDS.all, ...LABEL_LAYER_IDS].find((id) => map.getLayer(id));
    for (const l of alpineLayers(true)) map.addLayer(l, before);
  }
  for (const id of ALPINE_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', state.alpine ? 'visible' : 'none');
}

/** Scheda di un itinerario Camptocamp (punto o traccia), con le ultime uscite con traccia GPS via Worker. */
initRouteProfile(
  map,
  dtm,
  routeOfflineBlock({
    map,
    env: downloadEnv,
    name: () => document.querySelector('.route-card .route-card-title, .route-card .strava-pop > strong')?.textContent || title.placeName || 'Itinerario',
    onSaved: () => void offline.refresh(),
    notify: (text) => notices.message('offline-percorso', text),
  }),
);
const routeCard = new SkitourCard(map, WORKER_URL, () => shareView());
const sharedTrack = new SharedTrack(map, () => LABEL_LAYER_IDS.find((id) => map.getLayer(id)), () => shareView());

/** Link con inquadratura, terreno, strati e la traccia o l'itinerario della scheda aperta. */
function shareView(): void {
  const mine = sharedTrack.track ? { name: sharedTrack.name, coords: sharedTrack.track } : (myActivities.selectedTrack() ?? strava.selectedTrack() ?? intervals.selectedTrack());
  const url = buildShareUrl(canRecord() ? PUBLIC_APP_URL : `${location.origin}${location.pathname}`, location.hash, {
    set: state.imagerySet,
    flags: { ...state, terrainDsm: state.terrain === 'dsm', contours: state.contours === 'on' },
    sport: state.sport,
    light: state.light,
    palette: state.slopePalette,
    sunDay,
    sunMinutes,
    route: routeCard.selected ?? undefined,
    track: mine?.coords,
    trackName: mine?.name,
    pin: pointInfo.current ? [pointInfo.current.at.lat, pointInfo.current.at.lng] : undefined,
  });
  const what = mine ? 'Link copiato: contiene anche la traccia.' : routeCard.selected ? 'Link copiato, con l’itinerario scelto.' : 'Link della vista copiato.';
  const credit = document.querySelector<HTMLElement>('.maplibregl-ctrl-attrib .credits-owners')?.textContent ?? '© OpenStreetMap';
  const data = { title: `${mine?.name ?? (title.placeName || 'Alpine Earth 3D')} · Alpine Earth 3D`, url };
  // Nell'app la pagina non può aprire il menu di sistema: si usa quello di Android (chiuderlo non è un errore).
  if (canRecord()) return void Share.share({ title: data.title, url }).catch(() => undefined);
  // Con l'immagine allegata il telefono offre «copia immagine»: il link si copia anche negli appunti (subito, finché il
  // tocco vale).
  const copied = navigator.clipboard?.writeText(url).then(() => true, () => false) ?? Promise.resolve(false);
  void snapshot(map, `Alpine Earth 3D · ${credit}`, (g, width) => pointInfo.draw(g, width)).then(async (image) => {
    const r = await shareLink(data, navigator, legacyCopy, image);
    if (r === 'copied') notices.message('condividi', what, 4000);
    else if (r !== 'failed' && (await copied)) notices.message('condividi', 'Link copiato anche negli appunti.', 4000);
    else if (r === 'failed') notices.message('condividi', 'Condivisione non riuscita: riprova da un browser che permette di copiare negli appunti.');
  });
}

/**
 * Ricarica le sorgenti del terreno HD (rilievo e ombreggiatura) senza ricostruire lo stile: MapLibre segna le tessere
 * come scadute e continua a mostrarle finché la nuova versione non è pronta, poi le sostituisce una alla volta.
 */
function reloadHdSources(protocol?: string): void {
  for (const [id, src] of Object.entries(map.getStyle().sources)) {
    const tiles = 'tiles' in src ? src.tiles : undefined;
    if (!tiles?.some((t) => t.startsWith(`${HD_PROTOCOL}://`) || t.startsWith(`${DSM_PROTOCOL}://`))) continue;
    map.getSource<maplibregl.RasterDEMTileSource>(id)?.setTiles(protocol ? tiles.map((t) => t.replace(/^[a-z]+:\/\//, `${protocol}://`)) : tiles);
  }
}

/** Terreno nudo o con edifici e alberi: cambia il protocollo delle sorgenti HD, tessera per tessera. */
const setHdProtocol = (protocol: string): void => reloadHdSources(protocol);

function rebuildStyle(): void {
  map.setStyle(styleNow(), { diff: false });
  map.once('style.load', applyImageryVisibility);
}

/**
 * Dettaglio delle foto lontane. MapLibre di default (9,3 livelli sullo schermo, rapporto 3) scende fino a z10
 * verso l'orizzonte; in alta qualità al massimo 4 livelli (misurato 2026-12-07 al Sella: minimo z13, ma 2,3×
 * richieste). Non si applica al terreno: MapLibre 6.21 ignora questi parametri per la mesh e il terreno diventa piatto.
 * Né all'ombreggiatura e alle pendenze, che devono chiedere le stesse tessere del terreno (vedi demOverlayLevel).
 */
function applyPhotoDetail(): void {
  if (!highQuality) return;
  for (const [id, src] of Object.entries(map.getStyle().sources)) if (src.type === 'raster' && id !== SLOPE_SOURCE_ID && id !== SHADOW_SOURCE_ID) map.setSourceTileLodParams(4, 4, id);
}

/**
 * Ombreggiatura e pendenze chiedono lo stesso livello di tessere DEM del terreno: stesso passo (nello
 * stile, vedi TERRAIN_DEM_FACTOR) e stesso arrotondamento, per difetto come fa il terreno. Da sole le due
 * sorgenti arrotondano al livello più vicino e chiedevano un livello in più (misurato 2026-12-08 al
 * Sassolungo a zoom 15: z17 contro z16). Le pendenze usano sempre il DTM, anche quando il terreno è DSM.
 */
function demOverlayLevel(): void {
  for (const id of [HILLSHADE_SOURCE_ID, SLOPE_SOURCE_ID, SHADOW_SOURCE_ID]) {
    const source = map.getSource(id) as maplibregl.RasterTileSource | undefined;
    if (source) source.roundZoom = false;
  }
}

/** Ombreggiatura: scelta dall'interruttore, sempre accesa con "Solo rilievo" (senza foto il terreno è grigio uniforme)
 * e con le pendenze (dà il rilievo ai colori, con le stesse tessere DEM). */
function shadeMode(): ShadeMode {
  return state.imagerySet === RELIEF_SET_ID ? 'relief' : state.hillshade ? 'both' : 'photo';
}
/** Mesh/ortofoto: "Solo rilievo" o l'ultima scelta di foto (`photoSet`), con o senza ombreggiatura. */
function setShadeMode(mode: ShadeMode): void {
  if (mode !== 'relief') state.hillshade = mode === 'both';
  const set = mode === 'relief' ? RELIEF_SET_ID : state.imagerySet === RELIEF_SET_ID ? state.photoSet : state.imagerySet;
  save();
  if (set !== state.imagerySet) {
    state.imagerySet = set;
    save();
    sheet.setImagerySet(set);
    applyImageryVisibility();
    refreshDated(true);
    scheduleInfo();
  }
  applyHillshade();
  syncShadeButtons();
}

function hillshadeOn(): boolean {
  return state.hillshade || slopeShown() || state.sun || currentSet().id === RELIEF_SET_ID;
}

function applyHillshade(): void {
  if (map.getLayer(HILLSHADE_LAYER_ID)) map.setLayoutProperty(HILLSHADE_LAYER_ID, 'visibility', hillshadeOn() ? 'visible' : 'none');
}

/** Posizione del sole nel giorno e all'ora scelti, al centro della vista. */
function sunNow(): { azimuth: number; altitude: number } {
  return sunPosition(civilToDate(sunDay, sunMinutes, sunZone), sunAt[1], sunAt[0]);
}

/** Ultimi alba/tramonto calcolati: giorno e punto (a 0,1°) per cui valgono. */
let sunTimesKey = '';
/** Indirizzo delle tessere d'ombra già impostato: se non cambia (sole arrotondato a 0,5°) non si richiede nulla. */
let shadowUrlNow = '';

/**
 * Simulatore del sole: strato delle ombre, timeline in basso, luce dell'ombreggiatura che segue il sole. Con il sole
 * acceso le tessere d'ombra vengono richieste di nuovo a ogni passo dell'ora (la sorgente cambia indirizzo, MapLibre
 * tiene le vecchie finché le nuove non sono pronte).
 */
/** Al massimo una richiesta di tessere d'ombra ogni 150 ms: muovendo in fretta il cursore dell'ora conta solo l'ultimo valore. */
const SHADOW_THROTTLE_MS = 150;
let shadowTimer: ReturnType<typeof setTimeout> | undefined;
let shadowPending: { azimuth: number; altitude: number } | undefined;
function requestShadowTiles(azimuth: number, altitude: number): void {
  shadowPending = { azimuth, altitude };
  if (shadowTimer) return; // la prossima scadenza userà l'ultimo valore
  const flush = (): void => {
    shadowTimer = undefined;
    const want = shadowPending;
    shadowPending = undefined;
    if (!want) return;
    const url = shadowTilesUrl(SHADOW_PROTOCOL, want.azimuth, want.altitude);
    if (url === shadowUrlNow) return;
    shadowUrlNow = url;
    shadowTiles.setCurrent(want.azimuth, want.altitude);
    (map.getSource(SHADOW_SOURCE_ID) as maplibregl.RasterTileSource | undefined)?.setTiles([url]);
    shadowTimer = setTimeout(flush, SHADOW_THROTTLE_MS); // se nel frattempo è arrivato altro, parte alla scadenza
  };
  flush();
}

function applySun(): void {
  sunBar.setVisible(state.sun);
  document.body.classList.toggle('sun-on', state.sun);
  placeSunDisc();
  if (!state.sun) {
    setSimulatedSun(null);
  } else {
    const c = map.getCenter();
    // Il punto di riferimento del sole si sposta solo se la vista si allontana di oltre ~0,3° (circa 25 km): spostando
    // la mappa di poco il sole, e quindi le ombre, restano fermi.
    const moved = !sunTimesKey || Math.abs(c.lng - sunAt[0]) > 0.3 || Math.abs(c.lat - sunAt[1]) > 0.3;
    if (moved) {
      sunAt = [c.lng, c.lat];
      const zone = timeZoneAt(c.lat, c.lng);
      if (zone !== sunZone) {
        sunZone = zone;
        // Mai toccata, la timeline parte da «adesso» nel luogo: ora e giorno si riportano al fuso nuovo.
        if (!sunTouched) {
          const now = new Date();
          sunDay = todayCivil(now, zone);
          sunMinutes = civilMinutes(now, zone);
          sunBar.setDay(sunDay);
          sunBar.setMinutes(sunMinutes);
        }
      }
    }
    const key = `${sunDay}|${sunAt[0].toFixed(1)}|${sunAt[1].toFixed(1)}`;
    if (key !== sunTimesKey) {
      sunTimesKey = key;
      const t = sunTimes(sunDay, sunAt[1], sunAt[0], sunZone);
      sunBar.setTimes(t.sunrise, t.sunset, t.noon);
      sunMinutes = sunBar.minutes; // l'ora può essere stata riportata dentro la giornata di luce
    }
    const sun = sunNow();
    sunBar.setSun(sun.azimuth, sun.altitude);
    const at = civilToDate(sunDay, sunMinutes, sunZone);
    const mine = inUserZone(at, sunZone);
    sunBar.setZone(`Ora locale: ${zoneLabel(sunZone, at)}${mine ? ` · da te ${mine.text}${mine.dayShift ? (mine.dayShift > 0 ? ' (giorno dopo)' : ' (giorno prima)') : ''} (${mine.label})` : ''}`);
    setSimulatedSun(sun);
    placeSunDisc();
    requestShadowTiles(sun.azimuth, sun.altitude);
  }
  if (map.getLayer(SHADOW_LAYER_ID)) map.setLayoutProperty(SHADOW_LAYER_ID, 'visibility', state.sun ? 'visible' : 'none');
  applyHillshade();
  applyLight(map, state.imagerySet === RELIEF_SET_ID, state.light);
  syncShadeButtons();
}

function applySlope(): void {
  if (map.getLayer(SLOPE_LAYER_ID)) map.setLayoutProperty(SLOPE_LAYER_ID, 'visibility', slopeShown() ? 'visible' : 'none');
  slopeLegend.setVisible(state.slope);
  aspectLegend.hidden = !state.aspect;
  applyHillshade();
  applyTopoLook(map, state.imagerySet === RELIEF_SET_ID, slopeShown(), state.light, state.contours);
}

/**
 * Colorazione delle pendenze: sta nell'URL delle tessere, quindi se ne cambiano quelle della sorgente.
 * Le pendenze sono ricavate dalle quote già decodificate: nessuna richiesta in più.
 */
function applySlopePalette(): void {
  (map.getSource(SLOPE_SOURCE_ID) as maplibregl.RasterTileSource | undefined)?.setTiles([slopeTilesUrl(SLOPE_PROTOCOL, shownPalette())]);
  slopeLegend.setPalette(state.slopePalette);
}

function applyImageryVisibility(): void {
  for (const id of PISTE_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', pistesShown() ? 'visible' : 'none');
  applyHillshade();
  applyTopoLook(map, state.imagerySet === RELIEF_SET_ID, slopeShown(), state.light, state.contours);
  const set = currentSet();
  const visible = set.layers.filter((id) => id !== S2_RECENT_ID || s2Date !== null);
  for (const id of [BASE_WORLD_ID, BASE_LOWRES_ID]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible.includes(BASE_LOWRES_SOURCE_ID) ? 'visible' : 'none');
  for (const s of IMAGERY) {
    const on = visible.includes(s.id);
    if (!map.getLayer(imageryLayerId(s.id))) continue;
    // A cascata: cambiano le fonti sopra, cambia l'URL e la mappa richiede le tessere (anche quelle prima saltate).
    const source = map.getSource<maplibregl.RasterTileSource>(s.id);
    const tiles = imageryTiles(s, visible);
    if (on && source && source.tiles?.[0] !== tiles[0]) source.setTiles(tiles);
    map.setLayoutProperty(imageryLayerId(s.id), 'visibility', on ? 'visible' : 'none');
  }
}

/**
 * Data della fonte Sentinel-2. Se non cambia non si tocca la sorgente: `setTiles` svuota e richiede tutte le tessere,
 * e succedeva a ogni spostamento oltre 25 km (nuova ricerca dei passaggi, stessa data). Misurato 2026-12-12 a z10:
 * 4 tessere già a schermo richieste di nuovo (dalla cache del browser, ma ridisegnate).
 */
function applyS2Date(d: S2Date): void {
  const same = s2Date?.date === d.date;
  s2Date = d;
  setS2Date(d.date, d.cloud);
  const source = map.getSource<maplibregl.RasterTileSource>(S2_RECENT_ID);
  if (source && source.tiles?.[0] !== S2_RECENT.tiles[0]) source.setTiles(S2_RECENT.tiles);
  sheet.setS2Dates(s2Dates, d.date);
  winterPanel.setDates(s2Dates, d.date);
  if (same) return;
  applyImageryVisibility();
  scheduleInfo();
}

/**
 * Passaggi del satellite sul centro della vista (catalogo STAC pubblico). Si ripete solo
 * se il centro si sposta di oltre 25 km: la nuvolosità è per scena da 110 km.
 */
async function refreshS2Dates(force = false): Promise<void> {
  if (!WORKER_URL) return;
  const c = map.getCenter();
  const [w, s, e, n] = S2_REGION;
  if (c.lng < w || c.lng > e || c.lat < s || c.lat > n) {
    // Fuori area il Worker non serve tessere: niente date, solo l'avviso. Al rientro si ricerca.
    s2QueryAt = null;
    s2Dates = [];
    sheet.setS2Dates('outside');
    return;
  }
  const near = s2QueryAt && Math.hypot((c.lng - s2QueryAt[0]) * 76, (c.lat - s2QueryAt[1]) * 111) < 25;
  if (!force && near) return;
  // Già cercato: si rimette la data dei passaggi recenti (tornando da "Stagioni" la fonte ha la data di un mese).
  if (!(force && s2QueryAt && s2Dates.length)) {
    s2QueryAt = [c.lng, c.lat];
    if (!s2Dates.length) sheet.setS2Dates('loading');
    try {
      s2Dates = await searchS2Dates(c.lng, c.lat);
    } catch (e) {
      console.warn('[s2]', e);
      sheet.setS2Dates('error');
      return;
    }
  }
  if (state.imagerySet !== S2_RECENT_ID) return;
  const keep = s2Date && s2Dates.find((d) => d.date === s2Date!.date);
  const next = keep ?? pickDefaultDate(s2Dates);
  if (next) applyS2Date(next);
  else sheet.setS2Dates(s2Dates);
}

function applySeasonDate(d: S2Date): void {
  seasonMonth = d.date.slice(0, 7);
  applyS2Date(d);
  sheet.setSeasons(seasons, d.date);
}

/**
 * Stagioni: un anno di passaggi sul centro della vista (12 mesi completi, due pagine del catalogo), il giorno
 * con meno nubi per mese. Si ripete solo oltre 25 km, come per i passaggi recenti.
 */
async function refreshSeasons(force = false): Promise<void> {
  if (!WORKER_URL) return;
  const c = map.getCenter();
  const [w, s, e, n] = S2_REGION;
  if (c.lng < w || c.lng > e || c.lat < s || c.lat > n) {
    seasonsAt = null;
    seasons = [];
    sheet.setSeasons('outside');
    return;
  }
  const near = seasonsAt && Math.hypot((c.lng - seasonsAt[0]) * 76, (c.lat - seasonsAt[1]) * 111) < 25;
  if (!force && near) return;
  if (!(force && seasonsAt && seasons.length)) {
    seasonsAt = [c.lng, c.lat];
    if (!seasons.length) sheet.setSeasons('loading');
    const { from, to } = lastFullMonths(new Date());
    try {
      seasons = bestPerMonth(await searchS2Range(c.lng, c.lat, from, to), from);
    } catch (err) {
      console.warn('[s2 stagioni]', err);
      sheet.setSeasons('error');
      return;
    }
  }
  if (state.imagerySet !== S2_SEASONS_ID) return;
  // Stesso mese scelto prima, altrimenti il più recente con un passaggio.
  const pick = seasons.find((m) => m.month === seasonMonth)?.best ?? [...seasons].reverse().find((m) => m.best)?.best;
  if (pick) applySeasonDate(pick);
  else sheet.setSeasons(seasons);
}

/** Passaggi del set datato scelto (Satellite live o Stagioni). */
function refreshDated(force = false): void {
  if (state.imagerySet === S2_RECENT_ID) void refreshS2Dates(force);
  else if (state.imagerySet === S2_SEASONS_ID) void refreshSeasons(force);
}

function placeLocality(p: Place): { name: string; meta: string } {
  return { name: p.name, meta: p.summitM ? `${p.group}, cima ${p.summitM.toLocaleString('it-IT')} m` : p.group };
}

/** Ultimo luogo scelto dalla ricerca: resta nel titolo finché la vista non se ne allontana. */
let picked: { name: string; meta: string; lng: number; lat: number } | null = null;

function flyToPlace(p: Place | SearchResult): void {
  const meta = 'detail' in p ? p.detail : placeLocality(p).meta;
  picked = { name: p.name, meta, lng: p.center[0], lat: p.center[1] };
  // I luoghi salvati hanno una vista scelta; i risultati di ricerca tengono l'orientamento attuale.
  const view = p.bearing !== undefined && p.pitch !== undefined ? { pitch: p.pitch, bearing: p.bearing } : { pitch: Math.max(map.getPitch(), 55) };
  map.flyTo({ center: p.center, zoom: p.zoom, ...view, duration: 2600, essential: true });
}

/** Località e cime con nome dalle tessere vettoriali già caricate (nessuna richiesta in più). */
function namedPointsInView(): NamedPoint[] {
  if (!map.getSource(LABELS_SOURCE_ID)) return [];
  const out: NamedPoint[] = [];
  for (const sourceLayer of ['place', 'mountain_peak']) {
    for (const f of map.querySourceFeatures(LABELS_SOURCE_ID, { sourceLayer })) {
      if (f.geometry.type !== 'Point') continue;
      const pr = f.properties as Record<string, string | number | undefined>;
      const name = (pr['name:it'] ?? pr.name) as string | undefined;
      if (!name) continue;
      const [lng, lat] = f.geometry.coordinates;
      out.push({ name, kind: String(pr.class ?? ''), lng, lat, ele: typeof pr.ele === 'number' ? pr.ele : undefined });
    }
  }
  return out;
}

// Titolo: località al centro della vista dai dati OSM; se mancano, il luogo salvato più vicino (entro 6 km), altrimenti niente.
function currentLocality(lng: number, lat: number): { name: string; meta: string } {
  if (picked && distanceKm(lng, lat, picked.lng, picked.lat) < 0.5) return picked;
  picked = null;
  const fromTiles = pickLocality(lng, lat, namedPointsInView());
  if (fromTiles) return fromTiles;
  let best: Place | null = null;
  let bestKm = 6;
  for (const p of PLACES) {
    const km = distanceKm(lng, lat, p.center[0], p.center[1]);
    if (km < bestKm) [best, bestKm] = [p, km];
  }
  return best ? placeLocality(best) : NO_LOCALITY;
}

// ------------------------------------------------------------------ errori tessere
map.on('error', (e: maplibregl.ErrorEvent) => {
  const sourceId = (e as unknown as { sourceId?: string }).sourceId;
  if (sourceId === TERRAIN_SOURCE_ID || sourceId === HILLSHADE_SOURCE_ID) {
    notices.report('Terreno', 'Il terreno può risultare piatto in quest’area.');
  } else if (sourceId === CONTOURS_SOURCE_ID) {
    notices.report('Curve di livello', 'Non disponibili in quest’area al momento.');
  } else if (sourceId === SLOPE_SOURCE_ID) {
    notices.report('Pendenze', 'Non disponibili in quest’area al momento.');
  } else if (sourceId === SHADOW_SOURCE_ID) {
    notices.report('Ombre del sole', 'Non disponibili in quest’area al momento.');
  } else if (sourceId === OSM_TRAILS_SOURCE_ID) {
    // Ripiego esplicito: senza il nostro archivio tornano i sentieri OpenFreeMap anche sulle Alpi.
    if (osmTrailsUrl) {
      console.warn('[sentieri OSM]', e.error?.message);
      osmTrailsUrl = undefined;
      rebuildStyle();
      notices.report('Sentieri', 'Dettaglio dei sentieri non disponibile: si vedono quelli di base.');
    }
  } else if (sourceId === SKITOURS_SOURCE_ID) {
    // Ripiego esplicito: senza l'archivio restano i topo skitour.fr e le piste/itinerari OSM.
    if (skitoursUrl) {
      console.warn('[Camptocamp]', e.error?.message);
      skitoursUrl = undefined;
      rebuildStyle();
      notices.report('Itinerari Camptocamp', 'Itinerari non disponibili al momento.');
    }
  } else if (sourceId === ALPINE_SOURCE_ID) {
    // Ripiego esplicito: senza l'archivio gli itinerari di alpinismo non si vedono, il resto non cambia.
    if (alpineUrl) {
      console.warn('[Camptocamp alpinismo]', e.error?.message);
      alpineUrl = undefined;
      rebuildStyle();
      notices.report('Alpinismo Camptocamp', 'Itinerari non disponibili al momento.');
    }
  } else if (sourceId === SKITOUR_FR_SOURCE_ID) {
    // Ripiego esplicito: senza l'archivio restano gli itinerari Camptocamp e OSM.
    if (skitourFrUrl) {
      console.warn('[skitour.fr]', e.error?.message);
      skitourFrUrl = undefined;
      rebuildStyle();
      notices.report('Topo skitour.fr', 'Tracce non disponibili al momento.');
    }
  } else if (sourceId === CLUB_SKI_SOURCE_ID) {
    if (clubSkiUrl) {
      console.warn('[Itinerari dei club alpini]', e.error?.message);
      clubSkiUrl = undefined;
      rebuildStyle();
      notices.report('Itinerari dei club alpini', 'Tracce non disponibili al momento.');
    }
  } else if (sourceId === LABELS_SOURCE_ID) {
    notices.report('Nomi (OpenFreeMap)', 'Le etichette non sono disponibili al momento.');
  } else if (sourceId && IMAGERY.some((s) => s.id === sourceId)) {
    notices.report(imageryById(sourceId).label, 'Si vede la fonte sottostante.');
  } else {
    console.warn('[map error]', e.error?.message);
  }
});

// ------------------------------------------------------------------ info al centro
let infoTimer = 0;
function scheduleInfo(): void {
  clearTimeout(infoTimer);
  infoTimer = window.setTimeout(updateInfo, 250);
}

async function updateInfo(): Promise<void> {
  const c = map.getCenter();

  const stackTopFirst = currentSet()
    .layers.map(imageryById)
    .filter((s) => drawnAtZoom(s, map.getZoom()))
    .sort((a, b) => drawRank(b) - drawRank(a));
  const image = await topCoveringSource(stackTopFirst, c.lng, c.lat);

  // Mapterhorn è un mosaico: le sue aree pubblicate dicono da quale dato viene il terreno al centro.
  // Le tessere arrivano fino a z15, quindi una sorgente più fine di ~1,6 m qui non si vede intera.
  const mapterhornAt = (): TerrainInfo => {
    const src = mapterhornSourceAt(map, c.lng, c.lat);
    if (!src) return { label: 'Mapterhorn', detail: 'fonte dell’area in caricamento' };
    if (!src.info) return { label: `Mapterhorn (${src.id})`, detail: 'fonte e passo: vedi attribuzioni Mapterhorn' };
    const tileM = Math.round(groundPixelM(MAPTERHORN.maxzoom, MAPTERHORN.tileSize, c.lat) * 10) / 10;
    const capped = src.info.resolutionM < tileM ? `, qui circa ${fmtRes(tileM)} (tessere fino a z${MAPTERHORN.maxzoom})` : '';
    return { label: src.info.label, detail: `passo ${fmtRes(src.info.resolutionM)}${capped}, tramite Mapterhorn` };
  };
  let terrain: TerrainInfo | null = null;
  if (state.terrain === 'hd' || state.terrain === 'dsm') {
    const at = activeHd().layerAt(c.lng, c.lat, HD_DEM.maxzoom);
    if (at?.layer)
      terrain = at.layer.id === MAPTERHORN.id
        ? mapterhornAt()
        : { label: at.layer.label, detail: hdTerrainDetail(at.layer) };
  } else {
    terrain = mapterhornAt();
  }
  credits.setCenter(centerShort({ image, terrain }), centerLine({ image, terrain }));

  title.set(currentLocality(c.lng, c.lat));
}

// ------------------------------------------------------------------ misure
let frames = 0;
let fps = 0;
map.on('render', () => frames++);
setInterval(() => {
  fps = frames;
  frames = 0;
  updateStats();
}, 1000);

/** Righe «Dati scaricati» e «Richieste» delle misure. */
function netRows(): [string, string][] {
  const n = netBytes();
  const fromNet = `${(n.requests - n.offline).toLocaleString('it-IT')} dalla rete`;
  return [
    ['Dati scaricati', fmtMB(n.bytes)],
    ['Richieste', n.offline ? `${fromNet} + ${n.offline.toLocaleString('it-IT')} dalla cache` : fromNet],
  ];
}

function updateStats(): void {
  stats.set([
    ['Frame al secondo', `${fps}${fps === 0 ? ' (vista ferma)' : ''}`],
    ['Primo caricamento', firstIdleMs === null ? 'in corso' : `${(firstIdleMs / 1000).toFixed(1)} s`],
    ['Zoom', map.getZoom().toFixed(2)],
    ...netRows(),
    ['Tessere DEM HD create', `${activeHd().builtTiles()}`],
    ['Tempo medio per tessera HD', `${activeHd().averageBuildMs().toFixed(0)} ms`],
  ]);
}

map.on('move', () => rail.update(map.getBearing()));

// La fascia inferiore resta sopra la striscia delle attribuzioni, qualunque sia la sua altezza.
const attrib = document.querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
if (attrib) {
  const sync = (): void => app.style.setProperty('--attrib-h', `${attrib.offsetHeight + 12}px`);
  new ResizeObserver(sync).observe(attrib);
  sync();
}
map.on('moveend', scheduleInfo);
// Simulatore del sole: al caricamento (alba e tramonto del luogo, ora dentro la giornata di luce) e a ogni spostamento.
map.once('load', () => {
  if (state.sun) applySun();
});
map.on('moveend', () => {
  if (state.sun) applySun();
});
map.on('moveend', () => refreshDated());
// Prima del primo passaggio noto il layer resta nascosto (niente tessere di una data a caso).
map.once('style.load', applyImageryVisibility);
// Alta qualità: foto lontane più nitide nelle viste inclinate (parametri di dettaglio per le sorgenti raster).
map.on('style.load', applyPhotoDetail);
// Ombreggiatura e pendenze seguono il livello delle tessere DEM del terreno, a ogni stile caricato.
map.on('style.load', demOverlayLevel);
refreshDated(true);
map.on('idle', scheduleInfo);
map.once('idle', () => {
  firstIdleMs = performance.now() - t0;
  updateStats();
  // Tessere mondiali z0–4 dello sfondo, in idle e una volta sola (src/map/worldPrefetch.ts).
  const base = IMAGERY.find((s) => s.id === BASE_LOWRES_SOURCE_ID);
  if (base && import.meta.env.PROD) void prefetchWorld(base.tiles[0]);
});
rail.update(map.getBearing());

// Tasti: frecce = sposta (MapLibre), Q/E = ruota, W/S = inclina.
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input, button, select, textarea')) return;
  if (e.key === 'q') map.easeTo({ bearing: map.getBearing() - 15, duration: 200 });
  if (e.key === 'e') map.easeTo({ bearing: map.getBearing() + 15, duration: 200 });
  if (e.key === 'w') map.easeTo({ pitch: Math.min(85, map.getPitch() + 5), duration: 200 });
  if (e.key === 's') map.easeTo({ pitch: Math.max(0, map.getPitch() - 5), duration: 200 });
});

// Neve dal satellite: sul terreno, sotto curve, sentieri e nomi.
const snowLayers: SnowLayers = new SnowLayers(
  map,
  WORKER_URL,
  () => [DEPTH_LAYER_ID, FRESH_LAYER_ID, COVERAGE_LAYER_ID].find((id) => map.getLayer(id)),
  (kind) => sheet.switchOff(kind === 'snow' ? 'snow' : 'wet-snow'),
);
// Vista inverno: linee della neve prevista nelle prossime 24 ore.
// Neve nuova e neve al suolo si escludono: sovrapposte si confondono.
const freshSnow: FreshSnow = new FreshSnow(map, WORKER_URL, dtm, (lng, lat) => elevationAt(dtm, lng, lat), () => (map.getLayer(COVERAGE_LAYER_ID) ? COVERAGE_LAYER_ID : undefined), (on) => {
  if (on && snowDepth.checked) snowDepth.setChecked(false);
});
const snowDepth: SnowDepth = new SnowDepth(map, WORKER_URL, dtm, (lng, lat) => elevationAt(dtm, lng, lat), () => [FRESH_LAYER_ID, COVERAGE_LAYER_ID].find((id) => map.getLayer(id)), freshSnow.status, (on) => {
  if (on && freshSnow.box.checked) freshSnow.setChecked(false);
});
document.querySelector('.bottom-tools')!.append(snowLayers.legend);
// Nell'app Android: registrazione della traccia. In sviluppo, con `?registra`, la stessa con un percorso finto.
let recorder: RecorderPanel | undefined;
const startRecorder = (plugin?: RecorderPlugin): void => {
  recorder = new RecorderPanel({
    map,
    workerUrl: WORKER_URL,
    button: rail.addRecord(),
    save: (file) => void importMine([file]),
    upload: {
      intervals: async (file, r) => {
        if (!intervals.canUpload) return 'Collega Intervals.icu dal Menu, con il permesso di caricare.';
        await intervals.offerUpload([file], [{ file: 0, startMs: r.id, name: r.name }]);
        return 'L’esito è nel Menu, sotto Intervals.icu.';
      },
      strava: async (file, r) => {
        if (!strava.canUpload) return 'Collega Strava dal Menu (di nuovo, se era già collegato), lasciando il permesso di caricare.';
        const ok = await confirmDialog({ title: 'Caricare su Strava?', body: [`«${r.name}» diventa un’attività del tuo profilo Strava, con la visibilità che hai lì. Per toglierla devi eliminarla su Strava.`], confirm: 'Carica' });
        return ok ? strava.upload(file, r.name, `alpine-earth-${r.id}`) : '';
      },
    },
    onOpen: () => {
      closeSheets();
      meteo.close();
      setWinter(false);
    },
    plugin,
  });
  app.append(recorder.root);
};
if (canRecord()) startRecorder();
else if (import.meta.env.DEV && new URLSearchParams(location.search).has('registra')) void import('./native/demoRecorder').then(({ demoRecorder }) => startRecorder(demoRecorder(map)));
// Chi guarda una traccia in diretta apre `?live=<id>`.
const liveView = new LiveView(map, WORKER_URL);
document.querySelector('.bottom-tools')!.append(liveView.card);
const liveId = liveIdFrom(location.search);
if (liveId) map.once('load', () => liveView.open(liveId));
// Nell'app Android il link condiviso arriva dal sistema, all'avvio o con l'app già aperta.
if (canRecord()) {
  const follow = (url?: string): void => {
    const id = url ? liveIdFrom(url) : null;
    if (id) liveView.open(id);
  };
  // Ritorno dal collegamento di Intervals.icu o Strava: la pagina si ricarica con i parametri, come nel sito.
  const finishLogin = (url?: string): boolean => {
    const search = url ? returnSearch(url) : null;
    if (!search) return false;
    // L'indirizzo di avvio resta lo stesso dopo la ricarica: si usa una volta sola.
    if (sessionStorage.getItem('ae3d-oauth-done') !== search) {
      sessionStorage.setItem('ae3d-oauth-done', search);
      location.replace(`${location.pathname}${search}${location.hash}`);
    }
    return true;
  };
  void NativeApp.addListener('appUrlOpen', (e) => void (finishLogin(e.url) || follow(e.url)));
  map.once('load', () => void NativeApp.getLaunchUrl().then((l) => void (finishLogin(l?.url) || follow(l?.url))));
}
if (state.snow) snowLayers.setOn('snow', true);
if (state.wetSnow) snowLayers.setOn('wet', true);

// Stazioni meteo in quota (Meteotrentino dal browser; Alto Adige e Tirolo dal file di valanghe.report, via Worker).
const stationsLayer: StationsLayer = new StationsLayer(map, WORKER_URL, (text) => notices.message('stazioni', text, 8000));
if (state.stations) stationsLayer.setOn(true);
// Bollettino valanghe: zone sul terreno e scheda; itinerari e tracce hanno la precedenza sul tocco.
const TRACK_HITS = new Set<string>([...SKITOUR_HIT_LAYERS, ...SKITOUR_FR_HIT_LAYERS, ...CLUB_SKI_HIT_LAYERS, ...ALPINE_HIT_LAYERS]);
const TRACK_HIT = /-hit$|^route-selected|^shared-track|^stations/;
const avalancheLayer: AvalancheLayer = new AvalancheLayer(
  map,
  () => (map.getLayer(COVERAGE_LAYER_ID) ? COVERAGE_LAYER_ID : undefined),
  (pt) => map.queryRenderedFeatures([[pt.x - 6, pt.y - 6], [pt.x + 6, pt.y + 6]]).some((f) => TRACK_HITS.has(f.layer.id) || TRACK_HIT.test(f.layer.id)),
);
avalancheLayer.legend.prepend(legendClose('il bollettino valanghe', () => sheet.switchOff('avalanche')));
document.querySelector('.bottom-tools')!.append(avalancheLayer.legend);
if (state.avalanche) avalancheLayer.setOn(true);

// Quota del punto: pressione prolungata (o clic destro). Sempre dal terreno nudo.
const pointInfo = new PointInfo(map, dtm, () => shareView(), (lng, lat) => describePlace(lng, lat, namedPointsInView()));
onLongPress(map, (at) => void pointInfo.show(at));

// Meteo: mappe di pioggia, neve e vento sul terreno. Aperto, nasconde il resto e lascia rilievo, nomi e strade.
const [weatherButton, winterButton] = rail.addToggles([
  { label: 'Meteo', icon: ICON.weather, on: false, onChange: (on) => (on ? meteo.open() : meteo.close()) },
  { label: 'Inverno: satellite recente, neve vista dal satellite e scialpinismo', icon: ICON.winter, on: false, onChange: (on) => setWinter(on) },
]);
weatherButton.classList.add('meteo-btn');

// Vista inverno: le condizioni sul terreno di adesso. Le scelte dell'utente si prendono in prestito e tornano spegnendola;
// come per il meteo si salvano le sue, quindi al prossimo avvio è spenta.
const WINTER_CARDS = ['alpine', 'bike', 'snow', 'wet-snow', 'ski', 'avalanche', 'stations'] as const;
const isCardOn = (card: (typeof WINTER_CARDS)[number]): boolean =>
  card === 'bike' ? state.sport === 'mtb' && state.trails : card === 'wet-snow' ? state.wetSnow : state[card];
let winterWas: { imagerySet: string; cards: [(typeof WINTER_CARDS)[number], boolean][] } | null = null;
const cardOn = (card: (typeof WINTER_CARDS)[number], on: boolean): void => {
  if (isCardOn(card) !== on) sheet.toggleCard(card);
};
const winterPanel: WinterPanel = new WinterPanel({
  map,
  fresh: freshSnow.legend,
  depth: snowDepth.legend,
  freshStatus: freshSnow.status,
  snowLegend: snowLayers.legend,
  avalancheLegend: avalancheLayer.legend,
  isOn: (card: WinterCard) => isCardOn(card),
  toggle: (card: WinterCard) => sheet.toggleCard(card),
  onDate: (d) => applyS2Date(d),
  onClose: () => setWinter(false),
});
app.append(winterPanel.root);
function setWinter(on: boolean): void {
  winterButton.setAttribute('aria-pressed', String(on));
  if (on === Boolean(winterWas)) return;
  freshSnow.setOn(on);
  snowDepth.setOn(on);
  if (on) {
    meteo.close();
    recorder?.setOpen(false);
    winterWas = { imagerySet: state.imagerySet, cards: WINTER_CARDS.map((card) => [card, isCardOn(card)]) };
    borrowed = { imagerySet: state.imagerySet, photoSet: state.photoSet, snow: state.snow, wetSnow: state.wetSnow, ski: state.ski, alpine: state.alpine, avalanche: state.avalanche, stations: state.stations, sport: state.sport, trails: state.trails };
    sheet.setImagerySet(S2_RECENT_ID);
    chooseImagery(S2_RECENT_ID);
    cardOn('ski', true);
    cardOn('snow', true);
    closeSheets();
    // Fonti abbreviate su una riga; l'elenco completo resta a un tocco.
    credits.setCompact(['OpenStreetMap', 'OpenMapTiles', [/EOX/i, 'EOX'], [/Copernicus/, 'Copernicus'], [/Open-Meteo/, 'Open-Meteo'], 'Mapterhorn']);
    winterPanel.setOpen(true);
    return;
  }
  const was = winterWas!;
  winterWas = null;
  winterPanel.setOpen(false);
  credits.setCompact(null);
  for (const [card, value] of was.cards) cardOn(card, value);
  sheet.setImagerySet(was.imagerySet);
  chooseImagery(was.imagerySet);
  borrowed = null;
  save();
}
const meteo: MeteoPanel = new MeteoPanel({
  map,
  layers: new MeteoLayers(map, () => (map.getLayer(COVERAGE_LAYER_ID) ? COVERAGE_LAYER_ID : undefined), (t) => notices.message('meteo', t, 10_000)),
  focus: new MapFocus(map, [...LABEL_LAYER_IDS, ...ROAD_LAYER_IDS]),
  elevationAt: (lng, lat) => elevationAt(activeHd(), lng, lat),
  placeName: () => title.placeName,
  onOpen: () => {
    closeSheets();
    recorder?.setOpen(false);
    // Le due viste prendono in prestito le scelte: una alla volta.
    setWinter(false);
    borrowed = { imagerySet: state.imagerySet, hillshade: state.hillshade };
    // Riga dei crediti su una sola riga: restano i titolari che la devono avere sempre in vista.
    credits.setCompact(['OpenStreetMap', 'OpenMapTiles', 'Open-Meteo.com', 'Mapterhorn']);
    setShadeMode('relief');
  },
  onClose: () => {
    weatherButton.setAttribute('aria-pressed', 'false');
    const was = borrowed;
    borrowed = null;
    credits.setCompact(null);
    if (was) setShadeMode(was.imagerySet === RELIEF_SET_ID ? 'relief' : was.hillshade ? 'both' : 'photo');
  },
});
app.append(meteo.root);

// Solo ora: al ritorno dall'autorizzazione aprono il Menu, che chiude gli altri pannelli (meteo compreso, creato qui sopra).
// Intervals.icu prima di Strava: toglie subito i suoi parametri dall'indirizzo.
void intervals.init();
void strava.init();

// Punto, traccia o itinerario arrivati con il link.
if (shared.extra?.pin) {
  const [lat, lng] = shared.extra.pin;
  // A tessere caricate, così c'è anche il nome del posto.
  void map.once('idle', () => void pointInfo.show(new maplibregl.LngLat(lng, lat)));
}
if (shared.extra?.track) sharedTrack.show(shared.extra.track, shared.extra.trackName);
if (shared.extra?.route)
  void routeCard.openRoute(shared.extra.route).then((ok) => {
    if (!ok) notices.message('condivisione', 'L’itinerario del link non è disponibile in questa vista.', 10_000);
  });

// Posizione condivisa da un'altra app (menu Condividi di Android, link geo:): volo e segnaposto.
const sharedPin = new SharedPin(map);
void openSharedFromUrl({
  workerUrl: WORKER_URL,
  notify: (t) => notices.message('condivisione', t, 12_000),
  geocode: async (q) => {
    // Una sola ricerca per condivisione: se Photon non risponde, Nominatim (ricerca esplicita, ammessa dalla policy).
    const near = map.getCenter().toArray() as [number, number];
    const [r] = await searchPlaces(q, near, AbortSignal.timeout(8000)).catch(() => searchNominatim(q, near, AbortSignal.timeout(10_000)));
    return r ? { lat: r.center[1], lng: r.center[0], label: r.name } : null;
  },
  onLocation: (p) => {
    sharedPin.show(p);
    flyToPlace({ name: p.label ?? 'Posizione condivisa', detail: coordsText(p.lat, p.lng), center: [p.lng, p.lat], zoom: arrivalZoom(p.zoom) });
  },
});

// Solo in sviluppo: espone mappa e DEM per lo script di verifica (scripts/smoke.mjs).
if (import.meta.env.DEV) Object.assign(window, { __map: map, __hd: dtm, __dsm: dsm, __slope: slopeTiles, __shadow: shadowTiles, __sun: () => ({ sunDay, sunMinutes, ...sunNow() }), __state: state });
