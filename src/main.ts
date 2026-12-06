import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
// MapLibre 6 cerca il worker accanto al proprio modulo: con il pre-bundling di Vite
// quel file non esiste (504). Il worker è autonomo, quindi lo serviamo come asset.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { HD_DEM, IMAGERY, IMAGERY_SETS, MAPTERHORN, PLACES, START_PLACE, imageryById, type Place } from './config/sources';
import { buildStyle, drawRank, HILLSHADE_LAYER_ID, HILLSHADE_SOURCE_ID, imageryLayerId, TERRAIN_SOURCE_ID, type TerrainMode } from './map/style';
import { registerPatProtocol } from './map/patProtocol';
import { topCoveringSource } from './map/coverage';
import { HdDem } from './dem/hdProtocol';
import { wcsLayer, xyzTerrariumLayer } from './dem/layers';
import { Semaphore } from './lib/async';
import { PlaceTitle } from './ui/placeTitle';
import { ControlRail } from './ui/controlRail';
import { LayersSheet } from './ui/layersSheet';
import { InfoBar } from './ui/infoBar';
import { Notices, StatsPanel } from './ui/feedback';
import { fmt, h } from './ui/dom';

const fmtRes = fmt.res;

maplibregl.setWorkerUrl(workerUrl);
registerPatProtocol();

// ------------------------------------------------------------------ stato
interface AppState {
  imagerySet: string;
  terrain: TerrainMode;
  hillshade: boolean;
  exaggeration: number;
  stats: boolean;
}
const STORAGE_KEY = 'ae3d-state-v2';
const defaults: AppState = { imagerySet: 'recenti', terrain: 'hd', hillshade: false, exaggeration: 1, stats: false };
const state: AppState = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<AppState>;
    const s = { ...defaults, ...saved };
    if (!IMAGERY_SETS.some((x) => x.id === s.imagerySet)) s.imagerySet = defaults.imagerySet;
    return s;
  } catch {
    return { ...defaults };
  }
})();
const save = (): void => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
const currentSet = () => IMAGERY_SETS.find((s) => s.id === state.imagerySet) ?? IMAGERY_SETS[0];

// ------------------------------------------------------------------ interfaccia
const app = document.getElementById('app')!;
const notices = new Notices();

// ------------------------------------------------------------------ DEM HD
const wcsLimit = new Semaphore(6);
const demFallbackMsg = 'Al suo posto si usa la fonte successiva (Mapterhorn).';
const demError = (label: string) => (id: string, err: unknown): void => {
  console.warn('[dem]', id, err instanceof Error ? err.message : err);
  notices.report(label, demFallbackMsg);
};
/** Tessere locali Trentino 0,5 m (facoltative: generate con `npm run tiles:tn`). */
interface LocalDemMeta {
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  tileSize: number;
  resolutionM: number;
  index: Record<string, string[]>;
}
const tnMeta: LocalDemMeta | null = await fetch(HD_DEM.tn05.metadataUrl)
  .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<LocalDemMeta>) : null))
  .catch(() => null);
if (!tnMeta) console.info('[dem] tessere Trentino 0,5 m assenti: vedi README (npm run tiles:tn)');
const tnIndex = new Set(Object.entries(tnMeta?.index ?? {}).flatMap(([z, keys]) => keys.map((k) => `${z}/${k}`)));
const extraDemAttribution = tnMeta ? [HD_DEM.tn05.attribution] : [];

const hd = new HdDem([
  ...(tnMeta
    ? [
        xyzTerrariumLayer({
          id: HD_DEM.tn05.id,
          label: HD_DEM.tn05.label,
          url: HD_DEM.tn05.tiles,
          tileSize: tnMeta.tileSize,
          maxzoom: tnMeta.maxzoom,
          minZoom: tnMeta.minzoom,
          resolutionM: tnMeta.resolutionM,
          bounds: tnMeta.bounds,
          hasTile: (z, x, y) => tnIndex.has(`${z}/${x}/${y}`),
          onError: demError(HD_DEM.tn05.label),
        }),
      ]
    : []),
  wcsLayer({ ...HD_DEM.bz05, semaphore: wcsLimit, onError: demError(HD_DEM.bz05.label) }),
  wcsLayer({ ...HD_DEM.bz25, semaphore: wcsLimit, onError: demError(HD_DEM.bz25.label) }),
  xyzTerrariumLayer({
    id: MAPTERHORN.id,
    label: 'Mapterhorn',
    url: MAPTERHORN.tiles[0],
    tileSize: MAPTERHORN.tileSize,
    maxzoom: MAPTERHORN.maxzoom,
    resolutionM: MAPTERHORN.resolutionM ?? 5,
    onError: () => notices.report('Mapterhorn', 'Il terreno può risultare piatto in quest’area.'),
  }),
]);
hd.register();

// ------------------------------------------------------------------ mappa
const hasHash = /^#\d/.test(location.hash);
const map = new maplibregl.Map({
  container: 'map',
  style: buildStyle({ terrain: state.terrain, imagerySet: currentSet(), hillshade: state.hillshade, exaggeration: state.exaggeration, extraDemAttribution }),
  center: START_PLACE.center,
  zoom: START_PLACE.zoom,
  pitch: START_PLACE.pitch,
  bearing: START_PLACE.bearing,
  maxPitch: 85,
  hash: true,
  attributionControl: { compact: false },
});
if (!hasHash) map.jumpTo({ center: START_PLACE.center, zoom: START_PLACE.zoom, pitch: START_PLACE.pitch, bearing: START_PLACE.bearing });
map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-right');

const t0 = performance.now();
let firstIdleMs: number | null = null;

const title = new PlaceTitle((p) => flyToPlace(p));
title.set(START_PLACE);

const rail = new ControlRail(
  {
    zoomBy: (d) => map.easeTo({ zoom: map.getZoom() + d, duration: 300 }),
    rotateBy: (deg) => map.easeTo({ bearing: map.getBearing() + deg, duration: 400 }),
    resetNorth: () => map.easeTo({ bearing: 0, duration: 500 }),
    setPitch: (deg) => map.jumpTo({ pitch: deg }),
    setExaggeration: (x) => {
      state.exaggeration = x;
      save();
      map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: x });
    },
  },
  { pitch: map.getPitch(), exaggeration: state.exaggeration },
);

const stats = new StatsPanel(state.stats);
const sheet = new LayersSheet(
  { imagerySet: state.imagerySet, terrain: state.terrain, hillshade: state.hillshade, stats: state.stats },
  {
    onImagerySet: (id) => {
      state.imagerySet = id;
      save();
      const set = currentSet();
      for (const s of IMAGERY) map.setLayoutProperty(imageryLayerId(s.id), 'visibility', set.layers.includes(s.id) ? 'visible' : 'none');
      scheduleInfo();
    },
    onTerrain: (mode) => {
      state.terrain = mode;
      save();
      map.setStyle(buildStyle({ terrain: mode, imagerySet: currentSet(), hillshade: state.hillshade, exaggeration: state.exaggeration, extraDemAttribution }));
    },
    onHillshade: (on) => {
      state.hillshade = on;
      save();
      map.setLayoutProperty(HILLSHADE_LAYER_ID, 'visibility', on ? 'visible' : 'none');
    },
    onStats: (on) => {
      state.stats = on;
      save();
      stats.setVisible(on);
      updateStats();
    },
  },
);
const info = new InfoBar();

app.append(
  h('div', { class: 'top-left' }, [title.root, notices.root]),
  rail.root,
  h('div', { class: 'bottom' }, [sheet.root, info.root]),
  stats.root,
);

function flyToPlace(p: Place): void {
  map.flyTo({ center: p.center, zoom: p.zoom, pitch: p.pitch, bearing: p.bearing, duration: 2600, essential: true });
}

// Titolo: luogo noto più vicino al centro (entro 6 km), altrimenti l'area generica.
function nearestPlace(lng: number, lat: number): Place | null {
  let best: Place | null = null;
  let bestKm = 6;
  for (const p of PLACES) {
    const dx = (p.center[0] - lng) * 111.32 * Math.cos((lat * Math.PI) / 180);
    const dy = (p.center[1] - lat) * 110.57;
    const km = Math.hypot(dx, dy);
    if (km < bestKm) [best, bestKm] = [p, km];
  }
  return best;
}

// ------------------------------------------------------------------ errori tessere
map.on('error', (e: maplibregl.ErrorEvent) => {
  const sourceId = (e as unknown as { sourceId?: string }).sourceId;
  if (sourceId === TERRAIN_SOURCE_ID || sourceId === HILLSHADE_SOURCE_ID) {
    notices.report('Terreno', 'Il terreno può risultare piatto in quest’area.');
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
  const exag = state.exaggeration || 1;
  const elev = map.queryTerrainElevation(c);
  const ground = elev === null ? null : elev / exag;
  // Altezza della camera: distanza camera-centro proiettata sulla verticale.
  const mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
  const fov = (map.getVerticalFieldOfView() * Math.PI) / 180;
  const distPx = (0.5 * map.getCanvas().clientHeight) / Math.tan(fov / 2);
  const camera = ground === null ? null : ground + distPx * mpp * Math.cos((map.getPitch() * Math.PI) / 180);

  const stackTopFirst = currentSet()
    .layers.map(imageryById)
    .sort((a, b) => drawRank(b) - drawRank(a));
  const image = await topCoveringSource(stackTopFirst, c.lng, c.lat);

  // Mapterhorn usa sorgenti diverse per provincia: il passo dipende dal punto.
  const mapterhornDetail = (inBz: boolean | null): string =>
    inBz === null ? 'passo 2,5 m in Alto Adige, 5 m in Trentino' : inBz ? 'passo 2,5 m (fonte: DTM Alto Adige)' : 'passo 5 m in Trentino, 10–30 m in Veneto';
  let terrain: { label: string; detail: string } | null = null;
  if (state.terrain === 'hd') {
    const at = hd.layerAt(c.lng, c.lat, HD_DEM.maxzoom);
    if (at?.layer)
      terrain = at.layer.id === MAPTERHORN.id
        ? { label: 'Mapterhorn', detail: mapterhornDetail(false) }
        : at.layer.id === HD_DEM.tn05.id
          ? { label: at.layer.label, detail: `passo ${fmtRes(at.layer.resolutionM)}, rilievo 2014, tessere locali` }
          : { label: at.layer.label, detail: `passo ${fmtRes(at.layer.resolutionM)}, dal servizio WCS provinciale` };
  } else {
    terrain = { label: 'Mapterhorn', detail: mapterhornDetail(null) };
  }
  info.update({ image, terrain, lat: c.lat, lng: c.lng, groundM: ground, cameraM: camera });

  const near = nearestPlace(c.lng, c.lat);
  if (near) title.set(near);
  else title.set({ ...START_PLACE, name: 'Dolomiti', group: 'Trentino-Alto Adige', summitM: undefined });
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

function updateStats(): void {
  stats.set([
    ['Frame al secondo', `${fps}${fps === 0 ? ' (vista ferma)' : ''}`],
    ['Primo caricamento', firstIdleMs === null ? 'in corso' : `${(firstIdleMs / 1000).toFixed(1)} s`],
    ['Zoom', map.getZoom().toFixed(2)],
    ['Tessere DEM HD create', `${hd.builtTiles()}`],
    ['Tempo medio per tessera HD', `${hd.averageBuildMs().toFixed(0)} ms`],
    ['Esagerazione', `×${state.exaggeration.toFixed(1)}`],
  ]);
}

map.on('move', () => rail.update(map.getBearing(), map.getPitch()));

// La fascia inferiore resta sopra la striscia delle attribuzioni, qualunque sia la sua altezza.
const attrib = document.querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
if (attrib) {
  const sync = (): void => app.style.setProperty('--attrib-h', `${attrib.offsetHeight + 12}px`);
  new ResizeObserver(sync).observe(attrib);
  sync();
}
map.on('moveend', scheduleInfo);
map.on('idle', scheduleInfo);
map.once('idle', () => {
  firstIdleMs = performance.now() - t0;
  updateStats();
});
rail.update(map.getBearing(), map.getPitch());

// Tasti: frecce = sposta (MapLibre), Q/E = ruota, W/S = inclina.
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input, button, select, textarea')) return;
  if (e.key === 'q') map.easeTo({ bearing: map.getBearing() - 15, duration: 200 });
  if (e.key === 'e') map.easeTo({ bearing: map.getBearing() + 15, duration: 200 });
  if (e.key === 'w') map.easeTo({ pitch: Math.min(85, map.getPitch() + 5), duration: 200 });
  if (e.key === 's') map.easeTo({ pitch: Math.max(0, map.getPitch() - 5), duration: 200 });
});

// Solo in sviluppo: espone mappa e DEM per lo script di verifica (scripts/smoke.mjs).
if (import.meta.env.DEV) Object.assign(window, { __map: map, __hd: hd, __state: state });
