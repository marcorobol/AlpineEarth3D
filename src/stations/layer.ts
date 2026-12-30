/** Strato «Stazioni»: punti sulle stazioni meteo in quota, con l'ultima misura in una scheda. */
import type * as maplibregl from 'maplibre-gl';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import { MAX_AGE_MS, METEOTRENTINO, parseLinea, parseTrentinoLast, parseTrentinoList, stationLabel, type Reading, type Station } from './data';

const SOURCE = 'stations';
export const STATION_LAYERS = ['stations-dot', 'stations-label'] as const;
const REFRESH_MS = 10 * 60_000;
/** Più lontano i punti coprirebbero la mappa. */
const MIN_ZOOM = 8;
const WINDS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

const num = (v: number) => v.toLocaleString('it-IT');

function rows(r: Reading): HTMLElement[] {
  const wind = r.wind !== undefined ? `${r.dir !== undefined ? `da ${WINDS[Math.round(r.dir / 45) % 8]} ` : ''}${num(r.wind)} km/h${r.gust !== undefined ? `, raffiche ${num(r.gust)}` : ''}` : undefined;
  return (
    [
      ['Neve al suolo', r.snow !== undefined ? `${num(r.snow)} cm` : undefined],
      ['Neve fresca (24 h)', r.newSnow !== undefined ? `${num(r.newSnow)} cm` : undefined],
      ['Temperatura', r.temp !== undefined ? `${num(r.temp)} °C` : undefined],
      ['Vento', wind],
      ['Precipitazioni (24 h)', r.rain !== undefined ? `${num(r.rain)} mm` : undefined],
    ] as [string, string | undefined][]
  ).flatMap(([k, v]) => (v ? [h('dt', {}, [k]), h('dd', {}, [v])] : []));
}

function readingBlock(r: Reading | undefined): HTMLElement {
  if (!r || !(Date.now() - Date.parse(r.time) < MAX_AGE_MS)) return h('p', { class: 'weather-sub' }, ['Nessuna misura nelle ultime 24 ore.']);
  const when = new Date(r.time).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return h('div', {}, [h('div', { class: 'weather-sub' }, [`Misura di ${when}`]), h('dl', { class: 'station-values' }, rows(r))]);
}

export class StationsLayer {
  private on = false;
  private stations: Station[] = [];
  private card: OpenCard | null = null;
  private timer = 0;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
    private readonly notify: (text: string) => void,
  ) {
    map.on('click', 'stations-dot', (e) => this.open(e.features?.[0]?.properties?.id as string | undefined));
    map.on('mouseenter', 'stations-dot', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'stations-dot', () => (map.getCanvas().style.cursor = ''));
    map.on('style.load', () => this.draw());
    closeOnOtherCard(this, () => this.card?.close());
  }

  setOn(on: boolean): void {
    this.on = on;
    window.clearInterval(this.timer);
    if (!on) {
      this.card?.close();
      return this.draw();
    }
    this.timer = window.setInterval(() => void this.load(), REFRESH_MS);
    void this.load();
  }

  private async load(): Promise<void> {
    const text = async (url: string): Promise<string> => {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000), cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    };
    const results = await Promise.allSettled([
      text(`${METEOTRENTINO}/getListOfMeteoStations`).then(parseTrentinoList),
      this.workerUrl ? text(`${this.workerUrl}/stations`).then((t) => parseLinea(JSON.parse(t))) : Promise.reject(new Error('senza Worker')),
    ]);
    const found = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    if (found.length) this.stations = found;
    const missing = [results[0].status === 'rejected' ? 'Trentino' : '', results[1].status === 'rejected' ? 'Alto Adige e Tirolo' : ''].filter(Boolean);
    if (missing.length && this.on) this.notify(`Stazioni non disponibili ora: ${missing.join(', ')}.`);
    this.draw();
  }

  private draw(): void {
    try {
      if (!this.on || !this.stations.length) {
        for (const id of STATION_LAYERS) if (this.map.getLayer(id)) this.map.removeLayer(id);
        if (this.map.getSource(SOURCE)) this.map.removeSource(SOURCE);
        return;
      }
      const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: this.stations.map((s) => ({ type: 'Feature', properties: { id: s.id, label: stationLabel(s) }, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } })) };
      const src = this.map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else this.map.addSource(SOURCE, { type: 'geojson', data, attribution: 'Stazioni: <a href="https://www.meteotrentino.it/" target="_blank" rel="noopener">Meteotrentino</a>, <a href="https://valanghe.report/" target="_blank" rel="noopener">Servizi valanghe</a> e altri gestori (CC BY 4.0)' });
      if (!this.map.getLayer('stations-dot')) this.map.addLayer({ id: 'stations-dot', type: 'circle', source: SOURCE, minzoom: MIN_ZOOM, paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#1d4ed8', 'circle-stroke-width': 2.5 } });
      if (!this.map.getLayer('stations-label'))
        this.map.addLayer({ id: 'stations-label', type: 'symbol', source: SOURCE, minzoom: MIN_ZOOM + 1, layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-offset': [0, 1.1], 'text-anchor': 'top' }, paint: { 'text-color': '#12233f', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  private open(id: string | undefined): void {
    const s = this.stations.find((x) => x.id === id);
    if (!s) return;
    const values = h('div', {}, [s.code ? h('p', { class: 'weather-sub' }, ['Leggo le misure…']) : readingBlock(s.reading)]);
    const content = h('div', { class: 'strava-pop' }, [
      h('strong', {}, [s.name]),
      h('div', {}, [s.altitude ? `Stazione a ${num(Math.round(s.altitude))} m` : 'Stazione']),
      values,
      h('div', { class: 'weather-credit' }, [`Fonte: ${s.provider}, CC BY 4.0. Dati grezzi, non controllati; unità convertite da Alpine Earth 3D.`]),
    ]);
    this.card?.close();
    this.card = openBottomCard(this.map, content, 'Stazione meteo', this, () => (this.card = null));
    if (!s.code) return;
    void fetch(`${METEOTRENTINO}/getLastDataOfMeteoStation?codice=${encodeURIComponent(s.code)}`, { signal: AbortSignal.timeout(30_000) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        values.replaceChildren(readingBlock(parseTrentinoLast(await res.text())));
      })
      .catch(() => values.replaceChildren(h('p', { class: 'weather-sub' }, ['Misure non disponibili ora.'])));
  }
}
