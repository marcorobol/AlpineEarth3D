import type * as maplibregl from 'maplibre-gl';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { apiModel, byDay, fetchForecast, NOW_VARS, pointAt, POINT_VARS, weatherSymbol, type Day, type Hourly } from './openMeteo';
import { RAIN_BREAKS, RAIN_COLORS, SNOW_COLORS, WIND_STOPS, type MeteoLayers } from './meteoLayers';
import { DATA_URL, localDate, MODELS, modelsAt, runsOfDay, stepsByDay, type DaySteps, type Latest, type Model } from './maps';
import type { MapFocus } from './focus';
import { daylightGradient, lightAt } from './daylight';

const CACHE_MS = 30 * 60_000;
const WIND_KEY = 'ae3d-meteo-wind';

export interface MeteoPanelOptions {
  map: maplibregl.Map;
  layers: MeteoLayers;
  focus: MapFocus;
  elevationAt(lng: number, lat: number): Promise<number>;
  placeName(): string;
  /** Con il meteo la base è la cartina (e alla chiusura torna com'era). */
  onOpen(): void;
  onClose(): void;
}

const n0 = (v: number | null): string => (v === null ? '–' : String(Math.round(v)));
const mm = (v: number): string => (v < 0.05 ? '' : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
const compass = (deg: number | null): string => (deg === null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(deg / 45) % 8]);
const dayName = (date: string): string => new Date(`${date}T12:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' });
const ramp = (colors: readonly (readonly number[])[]): string => `linear-gradient(90deg, ${colors.map((c) => `rgb(${c[0]} ${c[1]} ${c[2]})`).join(', ')})`;

/**
 * Pannello del meteo. Chiuso a metà: cursore delle ore, legenda e scelta del giorno, con la mappa in vista. Alzato:
 * anche la previsione ora per ora del centro della vista, alla quota del terreno.
 */
export class MeteoPanel {
  readonly root: HTMLElement;
  private readonly when: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly playBtn: HTMLButtonElement;
  private playing = false;
  /** Cambia a ogni avvio o stop: il giro di riproduzione precedente si ferma. */
  private run = 0;
  private readonly status: HTMLElement;
  private shown = 0;
  private wind = localStorage.getItem(WIND_KEY) === '1';
  private readonly tabs: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly values: Record<'cloud' | 'rain' | 'snow' | 'wind', HTMLElement>;
  private readonly snowRamp: HTMLElement;
  /** Serie oraria del punto sotto la croce, per il modello mostrato. */
  private here: { key: string; at: number; data: Hourly } | null = null;
  private hereKey = '';
  private readonly grip: HTMLElement;
  private model: Model = MODELS[0];
  private readonly select: HTMLSelectElement;
  private days: DaySteps[] = [];
  private day = 0;
  private hour = 0;
  private open_ = false;
  private expanded = false;
  private point: { days: Day[]; elevation: number; lng: number; lat: number; at: number } | null = null;
  private request = 0;
  private pointRequest = 0;

  constructor(private readonly o: MeteoPanelOptions) {
    this.when = h('strong', { class: 'meteo-when' });
    this.slider = h('input', { type: 'range', min: '0', max: '0', value: '0', class: 'meteo-slider', 'aria-label': 'Ora della previsione' });
    this.slider.addEventListener('input', () => {
      this.stop();
      this.setHour(Number(this.slider.value));
    });
    this.playBtn = h('button', { type: 'button', class: 'meteo-play', 'aria-label': 'Riproduci le ore', onclick: () => (this.playing ? this.stop() : this.play()) }, ['▶']);
    this.tabs = h('div', { class: 'meteo-days' });
    this.status = h('div', { class: 'meteo-status', role: 'status' });
    this.detail = h('div', { class: 'meteo-detail', hidden: true });
    const model = h('select', { class: 'meteo-model', 'aria-label': 'Modello' }, []);
    this.select = model;
    model.addEventListener('change', () => {
      this.model = MODELS.find((m) => m.id === model.value) ?? MODELS[0];
      this.day = 0;
      void this.loadTimes();
    });
    // Legenda e valore del punto sotto la croce, una colonna per strato; quella del vento accende le frecce.
    this.values = { cloud: h('b', {}, ['–']), rain: h('b', {}, ['–']), snow: h('b', {}, ['–']), wind: h('b', {}, ['–']) };
    const bar = (css: string): HTMLElement => h('i', { style: `background:${css}` });
    this.snowRamp = h('small', {}, []);
    const column = (name: string, value: HTMLElement, scale: HTMLElement[]): HTMLElement => h('span', { class: 'meteo-col' }, [h('span', {}, [name]), value, ...scale]);
    const legend = h('div', { class: 'meteo-legend' }, [
      column('nuvole', this.values.cloud, [bar('linear-gradient(90deg, #f8f0dd, #7687a3)'), h('small', {}, ['0–100%'])]),
      column('pioggia', this.values.rain, [bar(ramp(RAIN_COLORS)), h('small', {}, [`fino a ${RAIN_BREAKS.at(-1)}+ mm/h`])]),
      column('neve', this.values.snow, [bar(ramp(SNOW_COLORS)), this.snowRamp]),
      this.windToggle(),
    ]);
    // La maniglia è un pulsante (tocco, clic o Invio); tutta la testata si trascina.
    const grip = h('button', { type: 'button', class: 'meteo-grip', 'aria-label': 'Previsione oraria: alza o abbassa il pannello', 'aria-expanded': 'false' });
    this.grip = grip;
    const head = h('div', { class: 'meteo-top' }, [
      grip,
      h('div', { class: 'meteo-head' }, [this.when, model, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi il meteo', onclick: () => this.close() }, [svg(ICON.close)])]),
    ]);
    this.root = h('section', { class: 'meteo-panel', 'aria-label': 'Meteo', hidden: true }, [head, h('div', { class: 'meteo-time' }, [this.playBtn, this.slider]), this.status, legend, this.tabs, this.detail]);
    this.drag(head, grip);
    // Il punto delle previsioni: il centro della mappa.
    o.map.getContainer().append(h('div', { class: 'meteo-cross', 'aria-hidden': 'true' }));
    // Sul telefono il pannello arriva in fondo: la riga delle attribuzioni sale sopra, di quanto è alto.
    new ResizeObserver(() => document.body.style.setProperty('--meteo-h', `${this.root.offsetHeight}px`)).observe(this.root);
    o.map.on('moveend', () => {
      if (this.open_ && this.pickModels()) void this.loadTimes();
      void this.loadPoint();
      if (this.open_ && this.days.length) {
        this.paintDaylight();
        void this.showHere();
        void this.follow();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open_) this.close();
    });
  }

  /** La colonna del vento è anche l'interruttore delle frecce: spente, i dati della mappa non si scaricano. */
  private windToggle(): HTMLButtonElement {
    this.o.layers.setWind(this.wind);
    const scale = h('small', {}, [this.wind ? 'frecce accese' : 'tocca: frecce']);
    const b = h('button', { type: 'button', class: 'meteo-col meteo-toggle', 'aria-pressed': String(this.wind), 'aria-label': 'Frecce del vento' }, [
      h('span', {}, ['vento']),
      this.values.wind,
      h('i', { style: `background:linear-gradient(90deg, ${WIND_STOPS.map((s) => s[1]).join(', ')})` }),
      scale,
    ]);
    b.addEventListener('click', () => {
      this.wind = !this.wind;
      localStorage.setItem(WIND_KEY, this.wind ? '1' : '0');
      b.setAttribute('aria-pressed', String(this.wind));
      scale.textContent = this.wind ? 'frecce accese' : 'tocca: frecce';
      this.o.layers.setWind(this.wind);
      if (this.days.length) void this.follow();
    });
    return b;
  }

  /** Valori del punto al centro della vista, per il modello e l'ora mostrati (una richiesta per punto, 30 minuti). */
  private async showHere(): Promise<void> {
    const step = this.days[this.day]?.steps[this.hour];
    if (!this.open_ || !step) return;
    const c = this.o.map.getCenter();
    const key = `${this.model.id}/${c.lat.toFixed(2)}/${c.lng.toFixed(2)}`;
    this.hereKey = key;
    if (this.here?.key !== key || Date.now() - this.here.at > CACHE_MS) {
      this.writeHere(null);
      try {
        const elevation = await this.o.elevationAt(c.lng, c.lat);
        const [data] = await fetchForecast([{ lat: c.lat, lng: c.lng, elevation }], NOW_VARS, 7, 1, undefined, `&models=${apiModel(this.model.id)}&timeformat=unixtime`);
        if (key !== this.hereKey) return;
        this.here = { key, at: Date.now(), data };
      } catch {
        return;
      }
    }
    // Nel frattempo l'ora può essere cambiata.
    const now = this.days[this.day]?.steps[this.hour];
    if (now && this.here) this.writeHere(pointAt(this.here.data, now.time));
  }

  private writeHere(p: ReturnType<typeof pointAt>): void {
    const num = (v: number): string => v.toLocaleString('it-IT', { maximumFractionDigits: v < 10 ? 1 : 0 });
    const text = (v: number | null | undefined, unit: string): string => (v === null || v === undefined ? '–' : `${num(v)}${unit}`);
    this.values.cloud.textContent = text(p?.cloud, '%');
    this.values.rain.textContent = text(p?.rain, ' mm');
    this.values.snow.textContent = text(p?.snow, ' cm');
    this.values.wind.textContent = `${text(p?.wind === null || p?.wind === undefined ? p?.wind : Math.round(p.wind), ' km/h')}${p && p.wind !== null ? ` ${compass(p.windDir)}` : ''}`;
  }

  get isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return;
    this.open_ = true;
    this.root.hidden = false;
    document.body.classList.add('meteo-mode');
    this.o.onOpen();
    this.o.focus.focus();
    this.expand(false);
    this.pickModels();
    this.o.layers.prepare();
    void this.loadTimes();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.stop();
    this.request++;
    this.pointRequest++;
    this.root.hidden = true;
    document.body.classList.remove('meteo-mode');
    this.o.layers.hide();
    this.o.focus.restore();
    this.o.onClose();
  }

  /** La testata si trascina in su per la previsione oraria, in giù per richiuderla (o chiudere il meteo). */
  private drag(head: HTMLElement, grip: HTMLElement): void {
    let start: number | null = null;
    let dragged = false;
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('select, .icon-btn')) return;
      start = e.clientY;
      dragged = false;
    });
    head.addEventListener('pointermove', (e) => {
      if (start === null) return;
      const dy = e.clientY - start;
      if (Math.abs(dy) < 8 && !dragged) return;
      if (!dragged) head.setPointerCapture(e.pointerId);
      dragged = true;
      this.root.style.transform = `translateY(${Math.max(0, dy)}px)`;
    });
    const end = (e: PointerEvent): void => {
      if (start === null) return;
      const dy = e.type === 'pointercancel' ? 0 : e.clientY - start;
      start = null;
      this.root.style.transform = '';
      if (!dragged) return;
      if (dy < -30) this.expand(true);
      else if (dy > 60 && !this.expanded) this.close();
      else if (dy > 30) this.expand(false);
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    grip.addEventListener('click', () => {
      // Il clic che chiude un trascinamento non conta.
      if (!dragged) this.expand(!this.expanded);
      dragged = false;
    });
  }

  private expand(on: boolean): void {
    this.expanded = on;
    this.detail.hidden = !on;
    this.root.classList.toggle('expanded', on);
    this.grip.setAttribute('aria-expanded', String(on));
    if (on) void this.loadPoint();
  }

  /** Modelli che coprono il centro della vista; true se quello scelto non va più bene ed è cambiato. */
  private pickModels(): boolean {
    const c = this.o.map.getCenter();
    const here = modelsAt(c.lng, c.lat);
    const keep = here.some((m) => m.id === this.model.id);
    if (!keep) [this.model, this.day] = [here[0], 0];
    if (this.select.dataset.list !== here.map((m) => m.id).join()) {
      this.select.dataset.list = here.map((m) => m.id).join();
      this.select.replaceChildren(...here.map((m) => h('option', { value: m.id }, [m.label])));
    }
    this.select.value = this.model.id;
    return !keep;
  }

  /** Scorre le ore del giorno scelto; la successiva parte quando le tessere di quella corrente sono arrivate. */
  private play(): void {
    if (!this.days[this.day]) return;
    if (this.hour >= this.days[this.day].steps.length - 1) this.setHour(0);
    this.playing = true;
    this.playBtn.textContent = '❚❚';
    this.playBtn.setAttribute('aria-label', 'Ferma');
    const run = ++this.run;
    void (async () => {
      for (;;) {
        await this.o.layers.ready();
        // Il tempo per guardare l'ora, a tessere arrivate.
        await new Promise((done) => window.setTimeout(done, 700));
        if (run !== this.run) return;
        if (this.hour >= this.days[this.day].steps.length - 1) return this.stop();
        this.setHour(this.hour + 1);
      }
    })();
  }

  private stop(): void {
    this.run++;
    this.playing = false;
    this.playBtn.textContent = '▶';
    this.playBtn.setAttribute('aria-label', 'Riproduci le ore');
  }

  private async loadTimes(): Promise<void> {
    this.stop();
    const req = ++this.request;
    this.when.textContent = 'Carico il meteo…';
    this.tabs.replaceChildren();
    this.snowRamp.textContent = this.model.snow ? 'per ora' : 'in mappa non distinta';
    try {
      const id = this.model.id;
      const newest = fetch(`${DATA_URL}/${id}/latest.json`, { signal: AbortSignal.timeout(20_000) }).then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Latest;
      });
      // Per le ore passate servono le corse degli ultimi tre giorni (UTC); se l'elenco non risponde si parte da adesso.
      const [latest, ...listed] = await Promise.all([newest, ...[2, 1, 0].map((d) => runsOfDay(id, new Date(Date.now() - d * 86_400_000)))]);
      const runs = (listed as Date[][]).flat();
      const days = stepsByDay(id, latest as Latest, runs, Date.now());
      if (req !== this.request) return;
      if (!days.length) throw new Error('nessun istante futuro');
      // Si apre su oggi, non su ieri.
      const today = Math.max(0, days.findIndex((d) => d.date === localDate(new Date())));
      this.days = days;
      this.setDay(this.day ? Math.min(this.day, days.length - 1) : today);
      void this.loadPoint();
    } catch (e) {
      if (req !== this.request) return;
      this.when.textContent = `Meteo non disponibile (${e instanceof Error ? e.message : String(e)})`;
      this.o.layers.hide();
    }
  }

  private setDay(i: number): void {
    this.stop();
    this.day = i;
    const steps = this.days[i].steps;
    this.slider.max = String(steps.length - 1);
    const now = Date.now();
    const today = localDate(new Date(now));
    const yesterday = localDate(new Date(now - 86_400_000));
    // Oggi si parte da adesso, gli altri giorni da mezzogiorno.
    const from = this.days[i].date === today ? steps.findIndex((s) => s.time.getTime() >= now - 3_600_000) : steps.findIndex((s) => s.time.getHours() >= 12);
    const name = (date: string): string => (date === today ? 'oggi' : date === yesterday ? 'ieri' : dayName(date));
    this.tabs.replaceChildren(...this.days.map((d, k) => h('button', { type: 'button', class: 'meteo-day', 'aria-pressed': String(k === i), onclick: () => this.setDay(k) }, [name(d.date)])));
    this.tabs.children[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.paintDaylight();
    this.setHour(Math.max(0, from));
    this.renderDetail();
  }

  /** Fasce di giorno e notte sul cursore, per il centro della vista. */
  private paintDaylight(): void {
    const steps = this.days[this.day]?.steps;
    if (!steps?.length) return;
    const c = this.o.map.getCenter();
    this.slider.style.setProperty('--daylight', daylightGradient(steps[0].time, steps[steps.length - 1].time, c.lat, c.lng));
  }

  private setHour(i: number): void {
    this.hour = i;
    this.slider.value = String(i);
    const s = this.days[this.day]?.steps[this.hour];
    if (!s) return;
    const past = s.time.getTime() < Date.now() - 3_600_000 ? ' · passato' : '';
    const c = this.o.map.getCenter();
    const light = lightAt(s.time, c.lat, c.lng);
    this.when.textContent = `${dayName(this.days[this.day].date)}, ore ${String(s.time.getHours()).padStart(2, '0')}:00${light === 'giorno' ? '' : ` · ${light}`}${past}`;
    void this.o.layers.show(this.model, s.base);
    void this.showHere();
    void this.follow();
  }

  /** Dice se l'ora scelta è ancora in arrivo o è asciutta, poi prepara quella dopo. */
  private async follow(): Promise<void> {
    const mine = ++this.shown;
    this.status.textContent = this.wind ? 'Carico pioggia, neve, nuvole e vento…' : 'Carico pioggia, neve e nuvole…';
    this.status.classList.add('busy');
    await this.o.layers.ready();
    const wet = await this.o.layers.wet();
    if (mine !== this.shown || !this.open_) return;
    this.status.classList.remove('busy');
    this.status.textContent = wet === false ? 'Nessuna pioggia né neve attorno al centro della vista' : '';
    const next = this.days[this.day]?.steps[this.hour + 1];
    if (next) await this.o.layers.warm(next.base);
  }

  /** Previsione del centro della vista (API, una chiamata): solo con il pannello alzato. */
  private async loadPoint(): Promise<void> {
    if (!this.open_ || !this.expanded) return;
    const c = this.o.map.getCenter();
    const p = this.point;
    if (p && Date.now() - p.at < CACHE_MS && Math.hypot((c.lng - p.lng) * 78, (c.lat - p.lat) * 111) < 1) return this.renderDetail();
    const req = ++this.pointRequest;
    if (!p) this.detail.replaceChildren(h('p', {}, ['Carico la previsione…']));
    try {
      const elevation = await this.o.elevationAt(c.lng, c.lat);
      const [data] = await fetchForecast([{ lat: c.lat, lng: c.lng, elevation }], POINT_VARS, 7, 1);
      if (req !== this.pointRequest) return;
      this.point = { days: byDay(data), elevation, lng: c.lng, lat: c.lat, at: Date.now() };
      this.renderDetail();
    } catch (e) {
      if (req !== this.pointRequest) return;
      this.point = null;
      this.detail.replaceChildren(h('p', {}, [`Previsione del punto non disponibile (${e instanceof Error ? e.message : String(e)}).`]));
    }
  }

  private renderDetail(): void {
    const p = this.point;
    if (!p || !this.expanded) return;
    const date = this.days[this.day]?.date;
    const day = p.days.find((d) => d.date === date) ?? p.days[0];
    this.detail.replaceChildren(
      h('strong', { class: 'weather-title' }, [this.o.placeName() || 'Centro della vista']),
      h('div', { class: 'weather-sub' }, [`Al centro della vista, quota ${Math.round(p.elevation).toLocaleString('it-IT')} m · ${weatherSymbol(day.code)[1]}, ${n0(day.min)}° / ${n0(day.max)}°`]),
      h('table', { class: 'weather-hours' }, [
        h('thead', {}, [h('tr', {}, ['Ore', '', '°C', 'mm', 'Vento', 'Raff.', 'Zero m'].map((t) => h('th', {}, [t])))]),
        h('tbody', {}, day.slots.map((s) =>
          h('tr', {}, [
            h('th', {}, [s.hour.slice(0, 2)]),
            h('td', { title: weatherSymbol(s.code)[1] }, [weatherSymbol(s.code)[0]]),
            h('td', {}, [`${n0(s.temp)}°`]),
            h('td', { class: 'weather-wet' }, [s.snow >= 0.05 ? `${mm(s.snow)} cm` : mm(s.rain)]),
            h('td', {}, [`${compass(s.windDir)} ${n0(s.wind)}`]),
            h('td', {}, [n0(s.gust)]),
            h('td', {}, [n0(s.zero)]),
          ]),
        )),
      ]),
      h('div', { class: 'weather-credit' }, [
        'Uscita di un modello, non un bollettino. ',
        h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, ['Weather data by Open-Meteo.com']),
        ' (',
        h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, ['CC BY 4.0']),
        ').',
      ]),
    );
  }
}
