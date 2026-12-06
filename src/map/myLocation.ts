import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { FeatureCollection, Polygon } from 'geojson'; // tipi inclusi con maplibre-gl

const SOURCE_ID = 'my-location-accuracy';
const FILL_ID = 'my-location-accuracy-fill';
const LINE_ID = 'my-location-accuracy-line';

export type LocateState = 'off' | 'locating' | 'on';

/**
 * Cerchio (poligono a 64 lati) di raggio `radiusM` metri attorno a un punto, in lon/lat.
 * Approssimazione locale (sfera), più che sufficiente per un'incertezza di qualche decina di metri.
 */
export function accuracyCircle(lng: number, lat: number, radiusM: number, sides = 64): Polygon {
  const R = 6_371_008.8;
  const dLat = (radiusM / R) * (180 / Math.PI);
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const ring: [number, number][] = [];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

export function geolocationErrorText(code: number): string {
  if (code === 1) return 'Permesso negato: abilita la posizione per questo sito nelle impostazioni del browser.';
  if (code === 3) return 'Il dispositivo non ha risposto in tempo. Riprova all’aperto o con il GPS attivo.';
  return 'Il dispositivo non riesce a determinare la posizione in questo momento.';
}

/**
 * La mia posizione: punto sul terreno 3D + cerchio di precisione, aggiornati finché attiva.
 * La posizione resta nel browser: l'app non la invia a nessun servizio.
 */
export class MyLocation {
  private watchId: number | null = null;
  private marker: maplibregl.Marker | null = null;
  private last: GeolocationPosition | null = null;
  private flyOnNextFix = false;
  state: LocateState = 'off';

  constructor(
    private readonly map: maplibregl.Map,
    private readonly onState: (s: LocateState) => void,
    private readonly onError: (message: string) => void,
  ) {
    // Il cerchio è un layer dello stile: va ricreato quando lo stile cambia (es. cambio di terreno).
    map.on('style.load', () => this.drawAccuracy());
  }

  /** Clic sul pulsante: attiva e centra; se già attiva, ricentra; se già centrata, disattiva. */
  toggle(): void {
    if (this.state === 'off') return this.start();
    if (this.state === 'locating') return;
    if (this.last && this.isCentered()) return this.stop();
    if (this.last) this.flyTo(this.last);
  }

  stop(): void {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.marker?.remove();
    this.marker = null;
    this.last = null;
    this.drawAccuracy();
    this.setState('off');
  }

  private start(): void {
    if (!('geolocation' in navigator)) {
      this.onError('Questo browser non offre la geolocalizzazione.');
      return;
    }
    this.setState('locating');
    this.flyOnNextFix = true;
    this.watchId = navigator.geolocation.watchPosition(
      (p) => this.update(p),
      (e) => {
        this.onError(geolocationErrorText(e.code));
        // Dopo una posizione valida un errore momentaneo non spegne il punto.
        if (!this.last) this.stop();
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  }

  private update(p: GeolocationPosition): void {
    this.last = p;
    const lngLat: [number, number] = [p.coords.longitude, p.coords.latitude];
    if (!this.marker) {
      const el = document.createElement('div');
      el.className = 'my-location';
      el.setAttribute('role', 'img');
      this.marker = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(this.map);
    }
    this.marker.setLngLat(lngLat);
    const acc = Math.round(p.coords.accuracy);
    this.marker.getElement().title = `La tua posizione (precisione ±${acc} m)`;
    this.marker.getElement().setAttribute('aria-label', this.marker.getElement().title);
    this.drawAccuracy();
    this.setState('on');
    if (this.flyOnNextFix) {
      this.flyOnNextFix = false;
      this.flyTo(p);
    }
  }

  private flyTo(p: GeolocationPosition): void {
    // Zoom adatto alla precisione: con ±1 km non ha senso arrivare a livello di sentiero.
    const zoom = p.coords.accuracy > 1000 ? 12 : p.coords.accuracy > 200 ? 14 : 15.5;
    this.map.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: Math.max(this.map.getZoom(), zoom), duration: 2200, essential: true });
  }

  private isCentered(): boolean {
    if (!this.last) return false;
    const a = this.map.project([this.last.coords.longitude, this.last.coords.latitude]);
    const c = this.map.project(this.map.getCenter());
    return Math.hypot(a.x - c.x, a.y - c.y) < 40;
  }

  private drawAccuracy(): void {
    const data: FeatureCollection = {
      type: 'FeatureCollection',
      features: this.last
        ? [{ type: 'Feature', properties: {}, geometry: accuracyCircle(this.last.coords.longitude, this.last.coords.latitude, this.last.coords.accuracy) }]
        : [],
    };
    const src = this.map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (src) src.setData(data);
    if (!this.last || (src && this.map.getLayer(LINE_ID))) return;
    // isStyleLoaded() è falso anche mentre arrivano tessere: si prova e, se lo stile non è pronto, si riprova a mappa ferma.
    try {
      if (!src) this.map.addSource(SOURCE_ID, { type: 'geojson', data });
      if (!this.map.getLayer(FILL_ID))
        this.map.addLayer({ id: FILL_ID, type: 'fill', source: SOURCE_ID, paint: { 'fill-color': '#2f7fe0', 'fill-opacity': 0.14 } });
      if (!this.map.getLayer(LINE_ID))
        this.map.addLayer({ id: LINE_ID, type: 'line', source: SOURCE_ID, paint: { 'line-color': '#2f7fe0', 'line-opacity': 0.55, 'line-width': 1.2 } });
    } catch {
      this.map.once('idle', () => this.drawAccuracy());
    }
  }

  private setState(s: LocateState): void {
    this.state = s;
    this.onState(s);
  }
}
