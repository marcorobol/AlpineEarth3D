/**
 * Prototipo CesiumJS (Fase 2): stesso DEM HD fuso e stesse ortofoto del visualizzatore
 * MapLibre, per misurare la risoluzione geometrica effettiva. Nessun Cesium ion:
 * token vuoto, nessuno strato di base predefinito, nessun geocoder.
 * Parametri URL: ?m=129|257 (campioni per lato dell'heightmap), ?sse=2 (errore
 * in pixel ammesso), ?terrain=hd|mapterhorn; hash come MapLibre (#zoom/lat/lng/bearing/pitch).
 */
import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  Cartographic,
  Credit,
  CustomHeightmapTerrainProvider,
  HeadingPitchRange,
  HeightmapTerrainData,
  ImageryLayer,
  Ion,
  Math as CMath,
  Matrix4,
  PerspectiveFrustum,
  Rectangle as CRectangle,
  UrlTemplateImageryProvider,
  Viewer,
  WebMercatorTilingScheme,
  type Rectangle,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import '@fontsource-variable/instrument-sans';
import '../style.css';
import './cesium.css';
import { HD_DEM, IMAGERY, IMAGERY_SETS, imageryById, LYNGEN_BOUNDS, START_PLACE, type ImagerySource } from '../config/sources';
import { createHdDem } from '../dem/setup';
import { HdDem } from '../dem/hdDem';
import { drawRank } from '../map/style';
import { lngLatTo3857 } from '../lib/mercator';
import { resolvePatUrl } from '../lib/patUrl';
import { h } from '../ui/dom';
import { setupFeatures } from './features';
import { setupCesiumUi } from './ui';
import { CesiumCredits, TERRAIN_CREDIT_PREFIX } from './credits';
import { TN_DSM_REGION_ARCHIVES } from '../config/demArchives';
import { SWISS_BOUNDS } from '../dem/swissDsm';
import type { LngLatBox } from '../map/credits';
import { ION_TOKEN } from './ion';
import { formatMapLibreHash, horizontalFov, MAPLIBRE_FOV_DEG, maplibreRange, maplibreZoom, parseMapLibreHash } from './camera';

// Letto da Cesium al primo uso (worker, texture del cielo): servito da scripts/vite/cesiumAssets.ts.
(window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = `${import.meta.env.BASE_URL}cesium/`;
Ion.defaultAccessToken = ION_TOKEN; // vuoto se non impostato: nessuna richiesta a ion

const q = new URLSearchParams(location.search);
const M = [65, 129, 257].includes(Number(q.get('m'))) ? Number(q.get('m')) : 129;
const SSE = Number(q.get('sse')) > 0 ? Number(q.get('sse')) : 2;
const TERRAIN = q.get('terrain') === 'mapterhorn' ? 'mapterhorn' : 'hd';
/** Livello massimo: z19 = passo 0,41 m con 257 campioni, 0,82 m con 129 (dati fino a 0,5 m). */
const MAX_LEVEL = 19;

// ------------------------------------------------------------------ terreno
const setup = await createHdDem((label, id, err) => console.warn('[dem]', label, id, err instanceof Error ? err.message : err));
const mapterhorn = setup.hd.layers[setup.hd.layers.length - 1];
const hd = TERRAIN === 'hd' ? setup.hd : new HdDem([mapterhorn]);
const maxLevel = TERRAIN === 'hd' ? MAX_LEVEL : 15;

/**
 * Heightmap da HdDem. CustomHeightmapTerrainProvider non permette di dichiarare l'ultimo
 * livello (restituire undefined significa "riprova"), quindi a maxLevel si crea la tessera
 * con childTileMask 0: Cesium smette di raffinare lì.
 */
class HdTerrainProvider extends CustomHeightmapTerrainProvider {
  constructor(
    options: ConstructorParameters<typeof CustomHeightmapTerrainProvider>[0],
    private readonly source: HdDem,
  ) {
    super(options);
  }
  override requestTileGeometry(x: number, y: number, level: number): Promise<HeightmapTerrainData> {
    return this.source.heights(level, x, y, M).then(
      (buf) =>
        new HeightmapTerrainData({
          buffer: buf ?? new Float32Array(M * M),
          width: M,
          height: M,
          childTileMask: level >= maxLevel ? 0 : 15,
        }),
    );
  }
}
const tilingScheme = new WebMercatorTilingScheme();
const terrainProviderFor = (source: HdDem): HdTerrainProvider =>
  new HdTerrainProvider(
    {
      width: M,
      height: M,
      tilingScheme,
      callback: () => undefined, // non usato: requestTileGeometry è ridefinito
      // Parti separate da «; »: CesiumCredits le divide e cita Bolzano, Trento ecc. solo dove la vista le copre.
      credit: new Credit(`${TERRAIN_CREDIT_PREFIX}${[...setup.extraAttribution, ...(source === setup.dsm ? setup.dsmExtraAttribution : []), 'DTM Provincia autonoma di Bolzano (CC0)', 'Mapterhorn'].join('; ')}</span>`, false),
    },
    source,
  );
const terrainProvider = terrainProviderFor(hd);
/** Terreno visualizzato: DTM (nudo) o DSM (con edifici e alberi, dove c'è: Trentino e Alto Adige). */
let showSurface = false;
const shownHd = (): HdDem => (showSurface && TERRAIN === 'hd' ? setup.dsm : hd);

// ------------------------------------------------------------------ immagini
const set = IMAGERY_SETS.find((s) => s.id === (q.get('set') ?? 'recenti')) ?? IMAGERY_SETS[0];
const imagery = (s: ImagerySource): ImageryLayer => {
  const isPat = s.tiles[0].startsWith('patmask://');
  const rectangle = s.bounds ? CRectangle.fromDegrees(...s.bounds) : undefined;
  return new ImageryLayer(
    new UrlTemplateImageryProvider({
      rectangle,
      url: (isPat
        ? // il filtro "nessun dato" è un protocollo MapLibre; qui solo il proxy (Vite o Cloudflare Worker)
          decodeURI(resolvePatUrl(s.tiles[0].replace(/^patmask:\/\//, ''), location.origin, import.meta.env.VITE_PAT_WMS_PROXY).href)
        : s.tiles[0]
      ).replace('{bbox-epsg-3857}', '{westProjected},{southProjected},{eastProjected},{northProjected}'),
      tilingScheme: new WebMercatorTilingScheme(),
      tileWidth: s.tileSize,
      tileHeight: s.tileSize,
      maximumLevel: s.maxzoom,
      credit: new Credit(s.attribution, true),
    }),
    // Le panoramiche PAT (tessere ≥ 2 km, z ≤ 14) hanno il bianco di "nessun dato": in MapLibre
    // lo toglie il protocollo patmask, qui si mostra il layer solo sulle tessere di terreno fini.
    isPat ? { rectangle, minimumTerrainLevel: 14 } : { rectangle },
  );
};

// ------------------------------------------------------------------ viewer
const viewer = new Viewer('globe', {
  baseLayer: false,
  terrainProvider,
  geocoder: false,
  baseLayerPicker: false,
  timeline: false,
  animation: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  fullscreenButton: false,
  infoBox: false,
  selectionIndicator: false,
  requestRenderMode: false,
  creditContainer: CesiumCredits.hiddenContainer(),
});
/** Fotografie dell'insieme scelto: si tolgono quelle attuali e si aggiungono le nuove, nell'ordine di disegno. */
const photoLayers: ImageryLayer[] = [];
function setImagery(id: string): void {
  const s = IMAGERY_SETS.find((x) => x.id === id) ?? IMAGERY_SETS[0];
  for (const l of photoLayers.splice(0)) viewer.imageryLayers.remove(l);
  const added = [...s.layers].map(imageryById).sort((a, b) => drawRank(a) - drawRank(b)).map(imagery);
  added.forEach((l, i) => {
    viewer.imageryLayers.add(l, i);
    photoLayers.push(l);
  });
}
setImagery(set.id);
const scene = viewer.scene;
const globe = scene.globe;
globe.maximumScreenSpaceError = SSE;
globe.tileCacheSize = 400;
globe.depthTestAgainstTerrain = true;
globe.preloadAncestors = true;

// ------------------------------------------------------------------ camera
const frustum = scene.camera.frustum as PerspectiveFrustum;
const fitFov = (): void => {
  const c = scene.canvas;
  const aspect = c.clientWidth / c.clientHeight;
  // Cesium: fov sul lato maggiore. Si replica il fov verticale di MapLibre.
  frustum.fov = CMath.toRadians(aspect >= 1 ? horizontalFov(MAPLIBRE_FOV_DEG, aspect) : MAPLIBRE_FOV_DEG);
};
fitFov();
new ResizeObserver(fitFov).observe(scene.canvas);

/** Quota del DEM HD nel punto (per centrare la camera come MapLibre, che la mette a terra). */
async function elevationAt(lng: number, lat: number): Promise<number> {
  const [mx, my] = lngLatTo3857(lng, lat);
  const box = { minX: mx - 1, maxX: mx + 1, minY: my - 1, maxY: my + 1 };
  for (const l of hd.layers) {
    const v = (await l.sampleBox(box, 1, 17))?.[0];
    if (v !== undefined && Number.isFinite(v)) return v;
  }
  return 0;
}

interface View { zoom: number; lat: number; lng: number; bearing: number; pitch: number }
const startView = (): View => parseMapLibreHash(location.hash) ?? {
  zoom: START_PLACE.zoom, lat: START_PLACE.center[1], lng: START_PLACE.center[0], bearing: START_PLACE.bearing, pitch: START_PLACE.pitch,
};
async function applyView(v: View, fly = 0): Promise<void> {
  const ground = await elevationAt(v.lng, v.lat);
  const target = Cartesian3.fromDegrees(v.lng, v.lat, ground);
  const range = maplibreRange(v.zoom, v.lat, scene.canvas.clientHeight);
  const offset = new HeadingPitchRange(CMath.toRadians(v.bearing), CMath.toRadians(v.pitch - 90), range);
  if (fly > 0) {
    await new Promise<void>((done) => scene.camera.flyToBoundingSphere(new BoundingSphere(target, 1), { offset, duration: fly, complete: done, cancel: done }));
    return;
  }
  scene.camera.lookAt(target, offset);
  scene.camera.lookAtTransform(Matrix4.IDENTITY);
}
const applyHash = (): Promise<void> => applyView(startView());
await applyHash();
const uiHooks: { sunClosed?: () => void; exclusive?: (on: boolean) => void } = {};
const features = setupFeatures({ viewer, hd, shadowHd: shownHd, onSunClosed: () => uiHooks.sunClosed?.(), onExclusive: (on) => uiHooks.exclusive?.(on) });

/** Punto del terreno sotto il pixel (x, y) del canvas, o null (cielo). */
function groundAt(x: number, y: number): Cartographic | null {
  const ray = scene.camera.getPickRay(new Cartesian2(x, y));
  const p = ray && globe.pick(ray, scene);
  return p ? Cartographic.fromCartesian(p) : null;
}

/** Vista corrente nel formato hash di MapLibre (per il confronto con lo stesso punto di vista). */
function currentMapLibreView(): string | null {
  const c = scene.canvas;
  const centre = groundAt(c.clientWidth / 2, c.clientHeight / 2);
  if (!centre) return null;
  const range = Cartesian3.distance(scene.camera.positionWC, Cartesian3.fromRadians(centre.longitude, centre.latitude, centre.height));
  const lat = CMath.toDegrees(centre.latitude);
  return formatMapLibreHash({
    zoom: maplibreZoom(range, lat, c.clientHeight),
    lat,
    lng: CMath.toDegrees(centre.longitude),
    bearing: CMath.toDegrees(scene.camera.heading),
    pitch: 90 + CMath.toDegrees(scene.camera.pitch),
  });
}

// ------------------------------------------------------------------ segnalibro (#zoom/lat/lng/bearing/pitch)
/** Come in MapLibre (`hash: true`): la vista è nell'indirizzo, e un indirizzo cambiato a mano sposta la camera. */
let lastHash = location.hash;
/**
 * Il centro si ricava con un raggio contro il terreno disegnato: finché le tessere non sono tutte arrivate il terreno
 * è grossolano e il raggio colpisce più lontano (zoom e centro sbagliati), quindi si scrive a caricamento finito.
 */
function syncHash(): void {
  if (!globe.tilesLoaded) return;
  const v = currentMapLibreView();
  if (v && v !== lastHash) {
    lastHash = v;
    history.replaceState(null, '', v);
  }
}
scene.camera.moveEnd.addEventListener(syncHash);
globe.tileLoadProgressEvent.addEventListener((n) => {
  if (n === 0) syncHash();
});
window.addEventListener('hashchange', () => {
  if (location.hash !== lastHash) {
    lastHash = location.hash;
    void applyHash();
  }
});

// ------------------------------------------------------------------ misure
/** Campi interni di Cesium (non API pubblica): solo per misure. */
interface QuadtreeTile {
  level: number;
  rectangle: Rectangle;
}
interface SurfaceInternals {
  _surface: { _tilesToRender: QuadtreeTile[]; _debug: { tilesVisited: number } };
}
const surface = (globe as unknown as SurfaceInternals)._surface;
const R = 6378137;

/** Livello e passo della mesh (m tra vertici) della tessera disegnata sotto il pixel. */
function meshAt(x: number, y: number): { level: number; cellM: number } | null {
  const g = groundAt(x, y);
  if (!g) return null;
  let best: QuadtreeTile | null = null;
  for (const t of surface._tilesToRender) {
    const r = t.rectangle;
    if (g.longitude >= r.west && g.longitude <= r.east && g.latitude >= r.south && g.latitude <= r.north)
      if (!best || t.level > best.level) best = t;
  }
  if (!best) return null;
  const widthM = (best.rectangle.east - best.rectangle.west) * R * Math.cos(g.latitude);
  return { level: best.level, cellM: widthM / (M - 1) };
}

let frames = 0;
let fps = 0;
let tFps = performance.now();
scene.postRender.addEventListener(() => {
  frames++;
  const now = performance.now();
  if (now - tFps >= 1000) {
    fps = (frames * 1000) / (now - tFps);
    frames = 0;
    tFps = now;
  }
});

function stats() {
  const c = scene.canvas;
  const levels = surface._tilesToRender.map((t) => t.level);
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return {
    renderer: 'cesium',
    terrain: TERRAIN,
    heightmap: M,
    sse: SSE,
    fps: +fps.toFixed(1),
    tilesLoaded: globe.tilesLoaded,
    tilesRendered: levels.length,
    maxLevel: levels.length ? Math.max(...levels) : null,
    centre: meshAt(c.clientWidth / 2, c.clientHeight / 2),
    foreground: meshAt(c.clientWidth / 2, c.clientHeight * 0.9),
    hdTiles: hd.builtTiles(),
    hdAvgMs: Math.round(hd.averageBuildMs()),
    jsHeapMB: mem ? Math.round(mem.usedJSHeapSize / 2 ** 20) : null,
    view: currentMapLibreView(),
  };
}

// ------------------------------------------------------------------ interfaccia (stessi componenti di MapLibre)
const panel = h('dl', { class: 'stats cesium-stats', hidden: true });
document.getElementById('app')!.append(panel);
// Attribuzioni compatte come in MapLibre; la fascia inferiore sta sopra la loro altezza.
const tnBounds = TN_DSM_REGION_ARCHIVES.reduce<LngLatBox>(
  (b, a) => [Math.min(b[0], a.bbox[0]), Math.min(b[1], a.bbox[1]), Math.max(b[2], a.bbox[2]), Math.max(b[3], a.bbox[3])],
  [180, 90, -180, -90],
);
const credits = new CesiumCredits(
  scene,
  [
    { test: /Bolzano/, bounds: [...HD_DEM.bz05.bounds] as LngLatBox },
    { test: /Trento/, bounds: tnBounds },
    { test: /Kartverket/, bounds: [...LYNGEN_BOUNDS] as LngLatBox },
    { test: /swissSURFACE3D/, bounds: SWISS_BOUNDS },
  ],
  new Map(IMAGERY.filter((i) => i.bounds).map((i) => [i.attribution, [...i.bounds!] as LngLatBox])),
);
document.getElementById('app')!.append(credits.root);
new ResizeObserver(() => document.getElementById('app')!.style.setProperty('--attrib-h', `${credits.root.offsetHeight + 12}px`)).observe(credits.root);
Object.assign(
  uiHooks,
  setupCesiumUi({
    scene,
    features,
    imagerySet: set.id,
    setImagery,
    flyTo: (v) => void applyView({ zoom: v.zoom, lat: v.lat, lng: v.lng, bearing: v.bearing ?? CMath.toDegrees(scene.camera.heading), pitch: v.pitch ?? Math.max(55, 90 + CMath.toDegrees(scene.camera.pitch)) }, 2.6),
    centre: () => {
      const g = groundAt(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2);
      return g ? { lng: CMath.toDegrees(g.longitude), lat: CMath.toDegrees(g.latitude) } : null;
    },
    currentView: currentMapLibreView,
    statsPanel: panel,
    setSurface: (on) => {
      showSurface = on;
      viewer.terrainProvider = terrainProviderFor(shownHd());
      features.terrainChanged();
    },
    surfaceAvailable: TERRAIN === 'hd',
  }),
);
const fmtMesh = (m: { level: number; cellM: number } | null) => (m ? `${m.cellM.toFixed(2)} m (livello ${m.level})` : '—');
setInterval(() => {
  const s = stats();
  const rows: [string, string][] = [
    ['Frame/s', s.fps.toFixed(0)],
    ['Passo mesh al centro', fmtMesh(s.centre)],
    ['Passo mesh in primo piano', fmtMesh(s.foreground)],
    ['Tessere disegnate', `${s.tilesRendered}, fino al livello ${s.maxLevel ?? '—'}`],
    ['Tessere DEM create', `${s.hdTiles}, ${s.hdAvgMs} ms in media`],
    ['Memoria JS', s.jsHeapMB === null ? 'non disponibile' : `${s.jsHeapMB} MB`],
  ];
  panel.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, [k]), h('dd', { class: 'num' }, [v])]));
}, 500);

if (import.meta.env.DEV || q.has('debug')) Object.assign(window, { __viewer: viewer, __hd: hd, __stats: stats });
