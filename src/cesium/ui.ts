import type { Scene } from 'cesium';
import { PLACES, RELIEF_SET_ID, S2_RECENT_ID, S2_SEASONS_ID, START_PLACE, type Place } from '../config/sources';
import { DEFAULT_SLOPE_PALETTE } from '../config/slopePalettes';
import { SPORTS, type Sport } from '../map/osmTrails';
import { distanceKm, pickLocality } from '../map/locality';
import { PlaceHistory, entryFromPlace } from '../search/history';
import { searchNominatim } from '../search/nominatim';
import { searchPlaces } from '../search/photon';
import { ControlRail, setCycleMode } from '../ui/controlRail';
import { h } from '../ui/dom';
import { Notices } from '../ui/feedback';
import { ICON } from '../ui/icons';
import { LayersSheet } from '../ui/layersSheet';
import { MenuSheet } from '../ui/menuSheet';
import { PlaceTitle } from '../ui/placeTitle';
import { shareLink } from '../ui/share';
import { SlopeLegend } from '../ui/slopeLegend';
import type { setupFeatures } from './features';

export interface CesiumUiOptions {
  scene: Scene;
  features: ReturnType<typeof setupFeatures>;
  /** Insieme di foto iniziale. */
  imagerySet: string;
  setImagery(id: string): void;
  /** Vola a un luogo (centro, zoom, e se noti inclinazione e direzione). */
  flyTo(v: { lng: number; lat: number; zoom: number; pitch?: number; bearing?: number }): void;
  /** Centro della vista sul terreno (null se inquadra il cielo). */
  centre(): { lng: number; lat: number } | null;
  /** Vista corrente nel formato hash di MapLibre. */
  currentView(): string | null;
  /** Pannello delle misure (interruttore nel Menu). */
  statsPanel: HTMLElement;
  /** Terreno con edifici e alberi (DSM) al posto del terreno nudo. */
  setSurface(on: boolean): void;
  surfaceAvailable: boolean;
}

const NO_LOCALITY = { name: '', meta: '' };
const placeLocality = (p: Place): { name: string; meta: string } => ({ name: p.name, meta: p.summitM ? `${p.group}, cima ${p.summitM.toLocaleString('it-IT')} m` : p.group });

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Interfaccia della vista Cesium: gli stessi componenti di MapLibre (titolo con ricerca, colonna dei pulsanti,
 * Livelli, Menu, legenda delle pendenze, timeline del sole) collegati agli strati Cesium. Non ci sono (ancora)
 * alpinismo/scialpinismo, curve di livello, luce dell'ombreggiatura, rilievo di edifici/alberi, alta qualità.
 */
export function setupCesiumUi(o: CesiumUiOptions): { sunClosed(): void; exclusive(on: boolean): void } {
  const { scene, features } = o;
  const notices = new Notices();

  let picked: { name: string; meta: string; lng: number; lat: number } | null = null;
  const centreOrStart = (): [number, number] => {
    const c = o.centre();
    return c ? [c.lng, c.lat] : START_PLACE.center;
  };
  const title = new PlaceTitle(
    {
      onPick: (p) => {
        picked = { name: p.name, meta: 'detail' in p ? p.detail : placeLocality(p).meta, lng: p.center[0], lat: p.center[1] };
        o.flyTo({ lng: p.center[0], lat: p.center[1], zoom: p.zoom, pitch: p.pitch, bearing: p.bearing });
      },
      search: (q, signal) => searchPlaces(q, centreOrStart(), signal),
      searchOnSubmit: (q, signal) => searchNominatim(q, centreOrStart(), signal),
    },
    new PlaceHistory(browserStorage(), PLACES.map(entryFromPlace)),
  );

  /** Titolo: località dai nomi già caricati (stessa regola di MapLibre), poi il luogo salvato più vicino (6 km). */
  function currentLocality(lng: number, lat: number): { name: string; meta: string } {
    if (picked && distanceKm(lng, lat, picked.lng, picked.lat) < 0.5) return picked;
    picked = null;
    const fromTiles = pickLocality(lng, lat, features.names.namedPoints());
    if (fromTiles) return fromTiles;
    let best: Place | null = null;
    let bestKm = 6;
    for (const p of PLACES) {
      const km = distanceKm(lng, lat, p.center[0], p.center[1]);
      if (km < bestKm) [best, bestKm] = [p, km];
    }
    return best ? placeLocality(best) : NO_LOCALITY;
  }
  const updateTitle = async (): Promise<void> => {
    const c = o.centre();
    if (!c) return;
    await features.names.ensureLoaded().catch(() => undefined);
    title.set(currentLocality(c.lng, c.lat));
  };
  scene.camera.moveEnd.addEventListener(() => void updateTitle());
  void updateTitle();

  // ------------------------------------------------------------ colonna a destra
  const rail = new ControlRail({
    resetNorth: () => scene.camera.flyTo({ destination: scene.camera.position, orientation: { heading: 0, pitch: scene.camera.pitch, roll: 0 }, duration: 0.5 }),
    locate: () => {
      if (!navigator.geolocation) return notices.message('posizione', 'Posizione: non disponibile in questo browser.');
      rail.setLocate('locating');
      navigator.geolocation.getCurrentPosition(
        (p) => {
          rail.setLocate('off');
          o.flyTo({ lng: p.coords.longitude, lat: p.coords.latitude, zoom: 14 });
        },
        (e) => {
          rail.setLocate('off');
          notices.message('posizione', `Posizione: ${e.message}`);
        },
        { enableHighAccuracy: true, timeout: 15000 },
      );
    },
    share: () =>
      void shareLink({ title: `${title.placeName || 'Alpine Earth 3D'} · Alpine Earth 3D`, url: location.href }).then((r) => {
        if (r === 'copied') notices.message('condividi', 'Link della vista copiato.', 4000);
        else if (r === 'failed') notices.message('condividi', 'Condivisione non riuscita: copia l’indirizzo dalla barra del browser.');
      }),
  });
  const updateRail = (): void => rail.update((scene.camera.heading * 180) / Math.PI);
  scene.camera.changed.addEventListener(updateRail);
  scene.camera.moveEnd.addEventListener(updateRail);

  // Sentieri e strade: spenti → escursionismo → mountain bike, come il pulsante di MapLibre (solo i due sport).
  const trailModes = [...SPORTS.map((s) => ({ id: s.id, label: s.label.replace(/ \(.*\)$/, '') })), { id: 'off', label: 'Sentieri e strade spenti' }];
  const buttons = rail.addToggles([
    { label: 'Nomi di cime, rifugi e località', icon: ICON.label, on: false, onChange: (on) => features.setNames(on) },
    {
      kind: 'cycle',
      icon: ICON.trailBike,
      modes: trailModes,
      value: 'off',
      onChange: (m) => features.setTrails(m as Sport | 'off'),
    },
    ...(o.surfaceAvailable
      ? [{ label: 'Edifici e alberi in rilievo (dove c’è il modello di superficie)', icon: ICON.surface, on: false, onChange: (on: boolean) => {
          notices.message('rilievo', on ? 'Edifici e alberi in rilievo (dove c’è il modello di superficie)' : 'Solo terreno, senza edifici e alberi', 4000);
          o.setSurface(on);
        } }]
      : []),
  ]);

  // ------------------------------------------------------------ Livelli
  let current = o.imagerySet;
  const slopeLegend = new SlopeLegend(DEFAULT_SLOPE_PALETTE, (id) => features.setSlopePalette(id));
  const sheet: LayersSheet = new LayersSheet(
    { imagerySet: current },
    {
      onImagerySet: (id) => {
        // Il relievo senza foto e Sentinel-2 hanno bisogno di strati che qui non ci sono: si resta sull'insieme attuale.
        if (id === RELIEF_SET_ID || id === S2_RECENT_ID || id === S2_SEASONS_ID) {
          notices.message('livelli', 'Questo insieme non è disponibile nella vista CesiumJS: scegli una fotografia o apri la vista MapLibre.', 6000);
          sheet.setImagerySet(current);
          return;
        }
        current = id;
        o.setImagery(id);
      },
      terrain: {
        slope: false,
        sun: false,
        onSlope: (on) => {
          features.setSlope(on);
          slopeLegend.setVisible(on);
        },
        onSun: (on) => {
          if (on && window.matchMedia('(max-width: 760px)').matches) sheet.setOpen(false);
          features.setSun(on);
        },
      },
      onOpen: () => menu.setOpen(false),
    },
  );
  slopeLegend.setVisible(false);

  const menu = new MenuSheet(
    { stats: false, quality: false },
    {
      onStats: (on) => {
        o.statsPanel.hidden = !on;
      },
      onQuality: async () => {
        notices.message('qualità', 'Nella vista CesiumJS il terreno è sempre alla massima definizione disponibile.', 6000);
        return false;
      },
      onOpen: () => sheet.setOpen(false),
    },
  );
  menu.addSection(features.buildExtraSection(), true);
  // Il primo collegamento porta alla vista MapLibre nello stesso punto.
  const link = menu.root.querySelector<HTMLAnchorElement>('.sheet-link');
  if (link) {
    link.textContent = 'Torna alla vista MapLibre';
    link.href = './';
    link.onclick = () => {
      link.href = `./${o.currentView() ?? ''}`;
    };
  }

  document.getElementById('app')!.append(
    h('div', { class: 'top-left' }, [h('div', { class: 'top-row' }, [menu.root, title.root]), notices.root]),
    rail.root,
    h('div', { class: 'bottom' }, [h('div', { class: 'bottom-tools' }, [sheet.root, slopeLegend.root, features.sunBar.root])]),
  );

  // Ganci inversi: timeline chiusa con la X → la scheda di Livelli si spegne; mesh di Google → il resto si ferma.
  return {
    sunClosed: () => sheet.setSunChecked(false),
    exclusive: (on: boolean) => {
      for (const b of buttons) {
        b.disabled = on;
        if (on) b.setAttribute('aria-pressed', 'false');
      }
      if (on) {
        setCycleMode(buttons[1], 'off');
        slopeLegend.setVisible(false);
        sheet.setSunChecked(false);
        sheet.root.querySelector('[data-card="slope"]')?.setAttribute('aria-checked', 'false');
      }
      for (const c of sheet.root.querySelectorAll<HTMLButtonElement>('[data-card]')) c.disabled = on;
    },
  };
}
