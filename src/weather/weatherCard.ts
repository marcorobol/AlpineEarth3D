import type * as maplibregl from 'maplibre-gl';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import { byDay, fetchForecast, POINT_VARS, weatherSymbol, type Day } from './openMeteo';

const CACHE_MS = 30 * 60_000;
const MOVE_KM = 1;

export interface WeatherCardOptions {
  map: maplibregl.Map;
  elevationAt(lng: number, lat: number): Promise<number>;
  placeName(): string;
  /** Pioggia e vento sul terreno: stato e interruttore. */
  layersOn(): boolean;
  toggleLayers(): void;
  onClose(): void;
}

const n0 = (v: number | null): string => (v === null ? '–' : String(Math.round(v)));
const mm = (v: number): string => (v < 0.05 ? '' : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
const compass = (deg: number | null): string => (deg === null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(deg / 45) % 8]);
const dayName = (date: string): string => new Date(`${date}T12:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' });

/** Scheda Meteo: previsione alla quota del terreno nel centro della vista, aggiornata quando ci si sposta. */
export class WeatherCard {
  private card: OpenCard | null = null;
  private body: HTMLElement | null = null;
  private shown: { lng: number; lat: number; at: number } | null = null;
  private days: Day[] = [];
  private selected = 0;
  private elevation = 0;
  private request = 0;

  constructor(private readonly o: WeatherCardOptions) {
    closeOnOtherCard(this, () => this.close());
    o.map.on('moveend', () => void this.refresh());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
  }

  open(): void {
    this.close();
    this.body = h('div', { class: 'weather' }, [h('p', {}, ['Carico le previsioni…'])]);
    this.card = openBottomCard(this.o.map, this.body, 'Meteo', this, () => {
      this.card = null;
      this.body = null;
      this.shown = null;
      this.request++;
      this.o.onClose();
    });
    void this.refresh();
  }

  close(): void {
    this.card?.close();
  }

  private async refresh(): Promise<void> {
    if (!this.body) return;
    const c = this.o.map.getCenter();
    if (this.shown && Date.now() - this.shown.at < CACHE_MS) {
      const km = Math.hypot((c.lng - this.shown.lng) * 111.3 * Math.cos((c.lat * Math.PI) / 180), (c.lat - this.shown.lat) * 111.3);
      if (km < MOVE_KM) return;
    }
    this.shown = { lng: c.lng, lat: c.lat, at: Date.now() };
    const req = ++this.request;
    try {
      const elevation = await this.o.elevationAt(c.lng, c.lat);
      const [data] = await fetchForecast([{ lat: c.lat, lng: c.lng, elevation }], POINT_VARS, 7);
      if (req !== this.request) return;
      this.days = byDay(data);
      this.elevation = elevation;
      this.render();
    } catch (e) {
      if (req !== this.request || !this.body) return;
      this.shown = null;
      // Niente dati vecchi presentati come quelli del punto.
      this.body.replaceChildren(h('p', {}, [`Previsioni non disponibili (${e instanceof Error ? e.message : String(e)}). Sposta la mappa o riapri per riprovare.`]));
    }
  }

  private render(): void {
    if (!this.body) return;
    const day = this.days[this.selected] ?? this.days[0];
    const tabs = this.days.map((d, i) => {
      const [icon, text] = weatherSymbol(d.code);
      return h('button', { type: 'button', class: 'weather-day', 'aria-pressed': String(d === day), title: text, onclick: () => { this.selected = i; this.render(); } }, [
        h('span', {}, [dayName(d.date)]),
        h('span', { class: 'weather-icon', 'aria-label': text }, [icon]),
        h('strong', {}, [`${n0(d.max)}°`]),
        h('span', {}, [`${n0(d.min)}°`]),
        h('span', { class: 'weather-wet' }, [d.snow >= 0.1 ? `${mm(d.snow)} cm` : d.rain >= 0.1 ? `${mm(d.rain)} mm` : ' ']),
      ]);
    });
    const rows = day.slots.map((s) =>
      h('tr', {}, [
        h('th', {}, [s.hour.slice(0, 2)]),
        h('td', { title: weatherSymbol(s.code)[1] }, [weatherSymbol(s.code)[0]]),
        h('td', {}, [`${n0(s.temp)}°`]),
        h('td', { class: 'weather-wet' }, [s.snow >= 0.05 ? `${mm(s.snow)} cm` : mm(s.rain)]),
        h('td', {}, [`${compass(s.windDir)} ${n0(s.wind)}`]),
        h('td', {}, [n0(s.gust)]),
        h('td', {}, [n0(s.zero)]),
      ]),
    );
    this.body.replaceChildren(
      h('strong', { class: 'weather-title' }, [`Meteo · ${this.o.placeName() || 'centro della vista'}`]),
      h('div', { class: 'weather-sub' }, [`Al centro della vista, quota ${Math.round(this.elevation).toLocaleString('it-IT')} m`]),
      h('div', { class: 'weather-days' }, tabs),
      h('table', { class: 'weather-hours' }, [
        h('thead', {}, [h('tr', {}, ['Ore', '', '°C', 'mm', 'Vento', 'Raff.', 'Zero m'].map((t) => h('th', {}, [t])))]),
        h('tbody', {}, rows),
      ]),
      h('button', { type: 'button', class: 'card-share', onclick: () => this.o.toggleLayers() }, [this.o.layersOn() ? 'Togli pioggia e vento dalla mappa' : 'Mostra pioggia e vento sulla mappa']),
      h('div', { class: 'weather-credit' }, [
        'Uscita di un modello (scelta automatica), non un bollettino. ',
        h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, ['Weather data by Open-Meteo.com']),
        ' (',
        h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, ['CC BY 4.0']),
        ').',
      ]),
    );
  }
}
