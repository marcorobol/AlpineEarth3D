import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { IMAGERY, MAPTERHORN, START_VIEW } from './config/sources';
import { buildStyle, HILLSHADE_LAYER_ID, imageryLayerId, TERRAIN_SOURCE_ID, HILLSHADE_SOURCE_ID } from './map/style';
import { Panel } from './ui/panel';
import { registerPatProtocol } from './map/patProtocol';
import { demLevelForZoom, tilePixelSizeM } from './lib/geo';
// MapLibre 6 cerca il worker accanto al proprio modulo: con il pre-bundling di Vite
// quel file non esiste (504). Il worker è autonomo, quindi lo serviamo come asset.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(workerUrl);
registerPatProtocol();

const DEFAULT_VISIBLE = ['s2cloudless-2024', 'tn-2015', 'bz-2023'];
const t0 = performance.now();

const map = new maplibregl.Map({
  container: 'map',
  style: buildStyle({ terrain: MAPTERHORN, imagery: IMAGERY, visibleImagery: DEFAULT_VISIBLE, hillshade: false }),
  ...START_VIEW,
  maxPitch: 85,
  attributionControl: { compact: false },
  hash: true,
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
map.addControl(new maplibregl.TerrainControl({ source: TERRAIN_SOURCE_ID, exaggeration: 1 }), 'top-right');

const panel = new Panel(document.getElementById('app')!, MAPTERHORN, IMAGERY, DEFAULT_VISIBLE, false, {
  onToggleImagery: (id, v) => map.setLayoutProperty(imageryLayerId(id), 'visibility', v ? 'visible' : 'none'),
  onToggleHillshade: (v) => map.setLayoutProperty(HILLSHADE_LAYER_ID, 'visibility', v ? 'visible' : 'none'),
  onResetView: () => map.flyTo({ ...START_VIEW, duration: 2000 }),
});

// Errori di tessera: raggruppati per sorgente e mostrati nel pannello.
const labelFor = (sourceId: string | undefined): string => {
  if (sourceId === TERRAIN_SOURCE_ID || sourceId === HILLSHADE_SOURCE_ID) return MAPTERHORN.label;
  return IMAGERY.find((s) => s.id === sourceId)?.label ?? sourceId ?? 'sconosciuta';
};
map.on('error', (e: maplibregl.ErrorEvent) => {
  const sourceId = (e as unknown as { sourceId?: string }).sourceId;
  console.warn('[map error]', sourceId, e.error?.message);
  panel.reportError(labelFor(sourceId));
});

// Misure: frame rate durante il rendering, tempo al primo "idle", griglia DEM.
let frames = 0;
let fps = 0;
let firstIdleMs: number | null = null;
map.on('render', () => frames++);
setInterval(() => {
  fps = frames;
  frames = 0;
  updateStats();
}, 1000);
map.once('idle', () => {
  firstIdleMs = performance.now() - t0;
  updateStats();
});
map.on('moveend', updateStats);

function updateStats(): void {
  const c = map.getCenter();
  const z = map.getZoom();
  const demLevel = demLevelForZoom(z, MAPTERHORN.maxzoom);
  const elev = map.queryTerrainElevation(c);
  panel.setStats([
    ['Zoom / pitch', `${z.toFixed(2)} / ${map.getPitch().toFixed(0)}°`],
    ['Centro', `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`],
    ['Quota terreno al centro', elev === null ? '—' : `${elev.toFixed(0)} m (DEM renderizzato)`],
    [
      'Livello DEM richiesto',
      `z${demLevel}${z > MAPTERHORN.maxzoom ? ' (sovra-zoom)' : ''} · passo griglia tessera ` +
        `${tilePixelSizeM(demLevel, MAPTERHORN.tileSize, c.lat).toFixed(2)} m`,
    ],
    ['Frame/s (solo in movimento)', `${fps}`],
    ['Primo caricamento completo', firstIdleMs === null ? 'in corso…' : `${(firstIdleMs / 1000).toFixed(1)} s`],
  ]);
}

// Solo in sviluppo: espone la mappa per lo script di verifica (scripts/smoke.mjs).
if (import.meta.env.DEV) (window as unknown as { __map: maplibregl.Map }).__map = map;
