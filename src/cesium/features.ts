import { Cartesian2, Cartographic, ImageryLayer, Math as CMath, type Cesium3DTileset, type Viewer } from 'cesium';
import { DEFAULT_SLOPE_PALETTE } from '../config/slopePalettes';
import { SlopeTiles } from '../dem/slopeTiles';
import { ShadowTiles } from '../dem/shadowTiles';
import type { HdDem } from '../dem/hdDem';
import { projectSun, sunMarker } from '../map/sunSky';
import { h } from '../ui/dom';
import { SunBar } from '../ui/sunBar';
import { MAPLIBRE_FOV_DEG } from './camera';
import { CesiumLabels } from './labels';
import { createTrailProvider } from './trails';
import type { Sport } from '../map/osmTrails';
import { DemRasterProvider } from './demProvider';
import { SunClock } from './sunClock';
import { ION_LAYERS, ION_TOKEN, loadIonLayer } from './ion';
import { loadSwissLayer, SWISS_ATTRIBUTION, SWISS_LAYERS } from './swisstopo';

/** Margini del segno del sole fuori schermo (i pulsanti stanno a sinistra: qui basta la fascia in basso). */
const SUN_MARGINS = { left: 30, right: 30, top: 40, bottom: 130 };
const SHADOW_THROTTLE_MS = 150;
/**
 * Pendenze e ombre solo sulle tessere di terreno di livello alto: con un livello minimo del provider Cesium chiederebbe
 * migliaia di tessere fini per ogni tessera di terreno lontana (e il browser si blocca).
 */
const OVERLAY_MIN_TERRAIN_LEVEL = 12;

export interface FeatureOptions {
  viewer: Viewer;
  hd: HdDem;
  /** Cambia le fotografie (id dell'insieme di strati); gli strati sopra le foto restano in cima. */
  setImagery: (id: string) => void;
  sets: { id: string; label: string }[];
  currentSet: string;
}

/**
 * Pannello e strati della vista Cesium: foto per zona, pendenze, ombre del sole con timeline e sole nel cielo,
 * 3D Tiles di swisstopo. Gli strati calcolati dal DEM sono quelli della vista MapLibre (`SlopeTiles`, `ShadowTiles`).
 */
export function setupFeatures(o: FeatureOptions): { raiseOverlays: () => void } {
  const { viewer, hd } = o;
  const scene = viewer.scene;
  const globe = scene.globe;
  const layers = viewer.imageryLayers;

  // ---------------------------------------------------------------- pendenze
  const slope = new SlopeTiles(hd);
  let slopeLayer: ImageryLayer | undefined;
  const setSlope = (on: boolean): void => {
    if (on && !slopeLayer) {
      const provider = new DemRasterProvider((z, x, y) => slope.tile(z, x, y, DEFAULT_SLOPE_PALETTE), { minimumLevel: 0, maximumLevel: 16, credit: 'Pendenze calcolate dal DEM' });
      slopeLayer = new ImageryLayer(provider.asProvider(), { alpha: 0.75, minimumTerrainLevel: OVERLAY_MIN_TERRAIN_LEVEL });
      layers.add(slopeLayer);
    } else if (!on && slopeLayer) {
      layers.remove(slopeLayer);
      slopeLayer = undefined;
    }
    raiseOverlays();
  };

  // ---------------------------------------------------------------- nomi
  const names = new CesiumLabels(scene);

  // ---------------------------------------------------------------- sentieri
  let trailLayer: ImageryLayer | undefined;
  let trailMode: Sport | 'off' = 'off';
  let trailRoads = true;
  async function applyTrails(): Promise<void> {
    if (trailLayer) layers.remove(trailLayer);
    trailLayer = undefined;
    if (trailMode === 'off') return;
    const mode = trailMode;
    const provider = await createTrailProvider({ sport: mode, roads: trailRoads });
    if (mode !== trailMode) return; // nel frattempo cambiato
    trailLayer = new ImageryLayer(provider.asProvider(), { minimumTerrainLevel: 10 });
    layers.add(trailLayer);
    raiseOverlays();
  }

  // ---------------------------------------------------------------- sole e ombre
  const shadow = new ShadowTiles(() => hd);
  const clock = new SunClock();
  let sunOn = false;
  let shown: ImageryLayer | undefined; // ombre già disegnate
  let loading: ImageryLayer | undefined; // ombre del passo più recente, ancora in arrivo
  let throttle: ReturnType<typeof setTimeout> | undefined;
  let pending: { azimuth: number; altitude: number } | undefined;
  let lastUrl = '';

  const finishSwap = (): void => {
    if (!loading) return;
    if (shown) layers.remove(shown);
    shown = loading;
    loading = undefined;
  };
  globe.tileLoadProgressEvent.addEventListener((n) => {
    if (n === 0) finishSwap();
  });

  function requestShadows(azimuth: number, altitude: number): void {
    pending = { azimuth, altitude };
    if (throttle) return;
    const flush = (): void => {
      throttle = undefined;
      const want = pending;
      pending = undefined;
      if (!want) return;
      const key = `${Math.round(want.azimuth * 2)}|${Math.round(want.altitude * 2)}`;
      if (key === lastUrl) return;
      lastUrl = key;
      shadow.setCurrent(want.azimuth, want.altitude);
      if (loading) layers.remove(loading); // mai mostrato: superato
      const provider = new DemRasterProvider((z, x, y) => shadow.tile(z, x, y, want.azimuth, want.altitude), { minimumLevel: 0, maximumLevel: 16, credit: 'Ombre calcolate dal DEM' });
      loading = new ImageryLayer(provider.asProvider(), { minimumTerrainLevel: OVERLAY_MIN_TERRAIN_LEVEL });
      layers.add(loading);
      raiseOverlays();
      throttle = setTimeout(flush, SHADOW_THROTTLE_MS);
    };
    flush();
  }

  const clearShadows = (): void => {
    for (const l of [shown, loading]) if (l) layers.remove(l);
    shown = loading = undefined;
    lastUrl = '';
    shadow.clear();
  };

  const sunDisc = h('div', { class: 'sun-disc', 'aria-hidden': 'true', hidden: true });
  scene.canvas.parentElement!.append(sunDisc);
  function placeSunDisc(): void {
    if (!sunOn) {
      sunDisc.hidden = true;
      return;
    }
    const { azimuth, altitude } = clock.position();
    sunDisc.hidden = altitude <= 0;
    if (sunDisc.hidden) return;
    const c = scene.canvas;
    const cam = scene.camera;
    const s = projectSun(azimuth, altitude, CMath.toDegrees(cam.heading), 90 + CMath.toDegrees(cam.pitch), MAPLIBRE_FOV_DEG, c.clientWidth, c.clientHeight);
    const m = sunMarker(s, c.clientWidth, c.clientHeight, SUN_MARGINS);
    sunDisc.classList.toggle('edge', m.clamped);
    sunDisc.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
    if (m.clamped) sunDisc.style.setProperty('--sun-dir', `${m.angle}rad`);
  }
  scene.postRender.addEventListener(placeSunDisc);

  /** Il luogo del sole è il punto del terreno al centro della vista. */
  function centre(): Cartographic | null {
    const c = scene.canvas;
    const ray = scene.camera.getPickRay(new Cartesian2(c.clientWidth / 2, c.clientHeight / 2));
    const p = ray && globe.pick(ray, scene);
    return p ? Cartographic.fromCartesian(p) : null;
  }

  const sunBar = new SunBar(clock.day, clock.minutes, {
    onChange: (day, minutes) => {
      clock.day = day;
      clock.minutes = minutes;
      clock.touched = true;
      applySun();
    },
    ready: () => globe.tilesLoaded,
    onClose: () => {
      sunCheck.checked = false;
      setSun(false);
    },
  });
  sunBar.setVisible(false);
  sunBar.root.classList.add('cesium-sun-bar');

  let lastKey = '';
  function applySun(): void {
    if (!sunOn) return;
    const c = centre();
    if (c) clock.place(CMath.toDegrees(c.longitude), CMath.toDegrees(c.latitude));
    const key = `${clock.day}|${clock.at[0].toFixed(1)}|${clock.at[1].toFixed(1)}`;
    if (key !== lastKey) {
      lastKey = key;
      const t = clock.times();
      sunBar.setDay(clock.day);
      sunBar.setTimes(t.sunrise, t.sunset, t.noon);
      clock.minutes = sunBar.minutes;
    }
    const sun = clock.position();
    sunBar.setSun(sun.azimuth, sun.altitude);
    sunBar.setZone(clock.zoneLine());
    placeSunDisc();
    requestShadows(sun.azimuth, sun.altitude);
  }
  scene.camera.moveEnd.addEventListener(applySun);

  function setSun(on: boolean): void {
    sunOn = on;
    sunBar.setVisible(on);
    if (on) {
      lastKey = '';
      applySun();
    } else {
      clearShadows();
      placeSunDisc();
    }
  }

  // ---------------------------------------------------------------- swisstopo
  const swiss = new Map<string, Cesium3DTileset>();
  const swissStatus = h('p', { class: 'cesium-note' });
  async function setSwiss(id: string, on: boolean): Promise<void> {
    const layer = SWISS_LAYERS.find((l) => l.id === id)!;
    const have = swiss.get(id);
    if (!on) {
      if (have) have.show = false;
      return;
    }
    if (have) {
      have.show = true;
      return;
    }
    swissStatus.textContent = `Carico «${layer.label}»…`;
    try {
      const ts = await loadSwissLayer(layer);
      scene.primitives.add(ts);
      swiss.set(id, ts);
      swissStatus.textContent = `${SWISS_ATTRIBUTION}: solo Svizzera.`;
    } catch (e) {
      swissStatus.textContent = `«${layer.label}» non disponibile (${e instanceof Error ? e.message : e}).`;
    }
  }

  // ---------------------------------------------------------------- Cesium ion (solo con il token)
  const ionTilesets = new Map<string, Cesium3DTileset>();
  const ionStatus = h('p', { class: 'cesium-note' });
  async function setIon(id: string, on: boolean): Promise<void> {
    const layer = ION_LAYERS.find((l) => l.id === id)!;
    const have = ionTilesets.get(id);
    // La mesh di Google ha già il proprio terreno: con il nostro sotto le due superfici si intersecano (quote diverse).
    if (id === 'google') setGoogleExclusive(on);
    if (have) {
      have.show = on;
      return;
    }
    if (!on) return;
    ionStatus.textContent = `Carico «${layer.label}»…`;
    try {
      const ts = await loadIonLayer(layer);
      scene.primitives.add(ts);
      ionTilesets.set(id, ts);
      ionStatus.textContent = layer.note;
    } catch (e) {
      if (id === 'google') setGoogleExclusive(false);
      ionStatus.textContent = `«${layer.label}» non disponibile (${e instanceof Error ? e.message : e}).`;
    }
  }

  /**
   * I termini di Google (Cesium, Schedule I) vietano di usare la sua mesh «con o vicino a una mappa non Google»:
   * mentre è accesa si nascondono il terreno e le foto proprie, gli edifici swisstopo e OSM e si bloccano gli altri
   * interruttori (pendenze e ombre stanno sul nostro terreno).
   */
  const others: HTMLInputElement[] = [];
  function setGoogleExclusive(on: boolean): void {
    globe.show = !on;
    for (const input of others) {
      if (on) input.checked = false;
      input.disabled = on;
    }
    if (on) {
      for (const ts of swiss.values()) ts.show = false;
      const osm = ionTilesets.get('osm');
      if (osm) osm.show = false;
      if (slopeLayer) setSlope(false);
      names.setVisible(false);
      if (sunOn) {
        sunOn = false;
        sunBar.setVisible(false);
        clearShadows();
        placeSunDisc();
      }
    }
  }

  // ---------------------------------------------------------------- pannello
  const set = h('select', { class: 'cesium-select', 'aria-label': 'Fotografie' }, o.sets.map((s) => h('option', { value: s.id, selected: s.id === o.currentSet }, [s.label])));
  set.addEventListener('change', () => {
    o.setImagery(set.value);
    raiseOverlays();
  });
  const check = (label: string, on: (v: boolean) => void): { row: HTMLElement; input: HTMLInputElement } => {
    const input = h('input', { type: 'checkbox' });
    input.addEventListener('change', () => on(input.checked));
    return { row: h('label', { class: 'cesium-check' }, [input, label]), input };
  };
  const trailSelect = h('select', { class: 'cesium-select', 'aria-label': 'Sentieri' }, [
    h('option', { value: 'off' }, ['Sentieri: spenti']),
    h('option', { value: 'hiking' }, ['Sentieri per l’escursionismo']),
    h('option', { value: 'mtb' }, ['Sentieri per la mountain bike']),
  ]);
  trailSelect.addEventListener('change', () => {
    trailMode = trailSelect.value as Sport | 'off';
    void applyTrails();
  });
  const roadsCheck = check('Strade asfaltate', (v) => {
    trailRoads = v;
    void applyTrails();
  });
  roadsCheck.input.checked = true;
  const namesCheck = check('Nomi (cime, rifugi, località)', (v) => names.setVisible(v));
  namesCheck.input.checked = true;
  names.setVisible(true);
  const slopeCheck = check('Pendenze', setSlope);
  const sunCheckRow = check('Sole e ombre', setSun);
  const sunCheck = sunCheckRow.input;
  const swissCheckBoxes = SWISS_LAYERS.map((l) => check(l.label, (v) => void setSwiss(l.id, v)));
  const swissChecks = swissCheckBoxes.map((c) => c.row);
  const ionCheckBoxes = ION_LAYERS.map((l) => ({ id: l.id, ...check(l.label, (v) => void setIon(l.id, v)) }));
  others.push(namesCheck.input, slopeCheck.input, sunCheck, ...swissCheckBoxes.map((c) => c.input), ...ionCheckBoxes.filter((c) => c.id !== 'google').map((c) => c.input));
  document.getElementById('app')!.append(
    h('section', { class: 'cesium-panel', 'aria-label': 'Strati' }, [
      h('h2', {}, ['Fotografie']),
      set,
      h('h2', {}, ['Sul terreno']),
      trailSelect,
      roadsCheck.row,
      namesCheck.row,
      slopeCheck.row,
      sunCheckRow.row,
      h('h2', {}, ['Svizzera in 3D (swisstopo)']),
      ...swissChecks,
      swissStatus,
      ...(ION_TOKEN ? [h('h2', {}, ['Cesium ion']), ...ionCheckBoxes.map((c) => c.row), ionStatus] : []),
    ]),
    h('div', { class: 'cesium-bottom' }, [sunBar.root]),
  );

  function raiseOverlays(): void {
    if (slopeLayer) layers.raiseToTop(slopeLayer);
    for (const l of [shown, loading]) if (l) layers.raiseToTop(l);
    if (trailLayer) layers.raiseToTop(trailLayer);
  }

  if (import.meta.env.DEV) Object.assign(window, { __sunClock: clock, __shadow: shadow, __slope: slope });
  return { raiseOverlays };
}
