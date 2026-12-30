import type * as maplibregl from 'maplibre-gl';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { byDay, fetchForecast, POINT_VARS, weatherSymbol, type Day } from './openMeteo';
import { RAIN_BREAKS, RAIN_COLORS, SNOW_COLORS, WIND_STOPS, type MeteoLayers, type MeteoMode, type PointValues } from './meteoLayers';
import { DEPTH_CM, FRESH_CM, FRESH_HOURS, SNOW_SCALE } from './snow';
import { DATA_URL, localDate, MODELS, modelsAt, runsOfDay, stepsByDay, type DaySteps, type Latest, type Model } from './maps';
import type { MapFocus } from './focus';
import { HEAVY_MM, MODERATE_MM, WEATHER_KEY } from './significant';
import { lightAt } from './daylight';
import { Timeline } from './timeline';

const CACHE_MS = 30 * 60_000;
const WIND_KEY = 'ae3d-meteo-wind';
const MODE_KEY = 'ae3d-meteo-mode';
const MODES: [MeteoMode, string][] = [['significant', 'Tempo significativo'], ['depth', 'Neve al suolo'], ['fresh', `Neve ${FRESH_HOURS} h`]];
/**
 * Ore scaricate insieme. Misurato il 2026-12-30: un giorno in 10 s con 2, 6–7 s con 4, instabile con 6; il server è
 * HTTP/1.1, quindi il browser apre al più 6 connessioni e ne restano per l'ora guardata.
 */
const PARALLEL_HOURS = 4;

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
  private readonly timeline: Timeline;
  /** Tutte le ore dei giorni, in fila, con il giorno e la posizione in esso. */
  private flat: { day: number; hour: number; time: Date; base: string; file: string }[] = [];
  private readonly playBtn: HTMLButtonElement;
  private playing = false;
  /** Cambia a ogni avvio o stop: il giro di riproduzione precedente si ferma. */
  private run = 0;
  private readonly status: HTMLElement;
  private shown = 0;
  /** Istante da ritrovare nel modello appena scelto. */
  private wanted: number | null = null;
  /** File già scaricati per `bufferKey` (modello, zona, vento). */
  private buffered = new Set<string>();
  private bufferKey = '';
  private buffering: AbortController | null = null;
  /** L'ora guardata sta ancora arrivando: nessun nuovo scaricamento in anticipo. */
  private loading = false;
  /** Margine in basso dato alla mappa quanto è alto il pannello, perché il centro (la croce) resti in vista. */
  private padding = 0;
  private cross!: HTMLElement;
  private wind = localStorage.getItem(WIND_KEY) === '1';
  private mode: MeteoMode = MODES.find(([m]) => m === localStorage.getItem(MODE_KEY))?.[0] ?? 'forecast';
  private readonly modeButtons = new Map<MeteoMode, HTMLButtonElement>();
  private sigKey!: HTMLElement;
  private snowKeyBox!: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly values: Record<'cloud' | 'rain' | 'snow' | 'wind', HTMLElement>;
  private readonly snowRamp: HTMLElement;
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
    this.timeline = new Timeline({
      onMove: (i) => this.writeWhen(i),
      onPick: (i) => this.goTo(i),
      onGrab: () => this.stop(),
      label: (t) => `${dayName(localDate(t))}, ore ${t.getHours()}`,
      dayLabel: (t) => dayName(localDate(t)),
    });
    this.playBtn = h('button', { type: 'button', class: 'meteo-play', 'aria-label': 'Riproduci le ore', onclick: () => (this.playing ? this.stop() : this.play()) }, ['▶']);
    this.tabs = h('div', { class: 'meteo-days' });
    this.status = h('div', { class: 'meteo-status', role: 'status' });
    this.detail = h('div', { class: 'meteo-detail', hidden: true });
    const model = h('select', { class: 'meteo-model', 'aria-label': 'Modello' }, []);
    this.select = model;
    model.addEventListener('change', () => {
      this.model = MODELS.find((m) => m.id === model.value) ?? MODELS[0];
      this.keepTime();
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
    this.root = h('section', { class: 'meteo-panel', 'aria-label': 'Meteo', hidden: true }, [head, h('div', { class: 'meteo-time' }, [this.playBtn, this.timeline.root]), this.modeRow(), this.status, this.significantKey(), this.snowScale(), legend, this.tabs, this.detail]);
    this.drag(head, grip);
    o.layers.onFreshProgress = (done, total) => {
      if (this.loading) this.status.textContent = `Sommo la neve: ${done} di ${total} ore…`;
    };
    this.setMode(this.mode);
    // Il punto delle previsioni: il centro della mappa.
    this.cross = h('div', { class: 'meteo-cross', 'aria-hidden': 'true' });
    o.map.getContainer().append(this.cross);
    // Sul telefono il pannello arriva in fondo: la riga delle attribuzioni sale sopra, di quanto è alto.
    new ResizeObserver(() => {
      document.body.style.setProperty('--meteo-h', `${this.root.offsetHeight}px`);
      this.fitCenter();
    }).observe(this.root);
    o.map.on('moveend', () => {
      if (this.open_ && this.pickModels()) void this.loadTimes();
      void this.loadPoint();
      if (this.open_ && this.days.length) {
        this.paintDaylight();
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

  /** File delle ore nelle 48 che seguono `from`. */
  private ahead(from: Date): string[] {
    const end = from.getTime() + FRESH_HOURS * 3_600_000;
    return this.flat.filter((s) => s.time.getTime() > from.getTime() && s.time.getTime() <= end).map((s) => s.file);
  }

  /** Valori del punto sotto la croce; null finché l'ora non è arrivata. */
  private writeHere(p: PointValues | null): void {
    const num = (v: number): string => v.toLocaleString('it-IT', { maximumFractionDigits: v < 10 ? 1 : 0 });
    const text = (v: number | null | undefined, unit: string): string => (v === null || v === undefined ? '–' : `${num(v)}${unit}`);
    const whole = (v: number | null | undefined): number | null => (v === null || v === undefined ? null : Math.round(v));
    this.values.cloud.textContent = text(whole(p?.cloud), '%');
    this.values.rain.textContent = text(p?.rain, ' mm');
    // Nei file la neve è in millimetri d'acqua equivalente.
    this.values.snow.textContent = text(p?.snow, ' mm');
    this.values.wind.textContent = `${text(whole(p?.wind), ' km/h')}${p && p.wind !== null ? ` ${compass(p.windDir)}` : ''}`;
  }

  /** Le viste a richiesta, una alla volta: toccando quella accesa si torna alla previsione. */
  private modeRow(): HTMLElement {
    const row = h('div', { class: 'meteo-modes' }, MODES.map(([mode, label]) => {
      const b = h('button', { type: 'button', class: 'meteo-signs', 'aria-pressed': 'false', onclick: () => this.setMode(this.mode === mode ? 'forecast' : mode, true) }, [label]);
      this.modeButtons.set(mode, b);
      return b;
    }));
    return row;
  }

  private setMode(mode: MeteoMode, byUser = false): void {
    this.mode = mode;
    if (byUser) localStorage.setItem(MODE_KEY, mode);
    for (const [m, b] of this.modeButtons) b.setAttribute('aria-pressed', String(m === mode));
    this.sigKey.hidden = mode !== 'significant';
    this.snowKeyBox.hidden = mode !== 'depth' && mode !== 'fresh';
    if (!this.snowKeyBox.hidden) this.paintSnowScale();
    this.root?.classList.toggle('plain', mode !== 'forecast');
    this.o.layers.setMode(mode);
    if (byUser && this.days.length) this.setHour(this.hour);
  }

  private snowScale(): HTMLElement {
    this.snowKeyBox = h('div', { class: 'meteo-sig-key', hidden: true });
    return this.snowKeyBox;
  }

  private paintSnowScale(): void {
    const breaks = this.mode === 'depth' ? DEPTH_CM : FRESH_CM;
    this.snowKeyBox.replaceChildren(
      ...SNOW_SCALE.map(([r, g, b], i) => h('span', {}, [h('i', { style: `background:rgb(${r} ${g} ${b})` }), `${breaks[i].toLocaleString('it-IT')}${i === SNOW_SCALE.length - 1 ? '+' : ''}`])),
      h('small', {}, [this.mode === 'depth' ? 'Spessore al suolo in cm, secondo il modello: in montagna può essere molto diverso dalla neve vera.' : `Neve che cade nelle ${FRESH_HOURS} ore dopo l’ora scelta, in cm (1 mm d’acqua ≈ 1 cm): senza assestamento, vento e fusione.`]),
    );
  }

  private significantKey(): HTMLElement {
    const swatch = ([r, g, b]: [number, number, number]): HTMLElement => h('i', { style: `background:rgb(${r} ${g} ${b})` });
    this.sigKey = h('div', { class: 'meteo-sig-key', hidden: true }, [
      ...WEATHER_KEY.map((k) => h('span', {}, [...k.colors.map(swatch), k.label])),
      h('small', {}, [`Dal più debole al più forte: pioggia e neve moderate da ${MODERATE_MM} mm/h, forti da ${HEAVY_MM}. Nebbia, gelicidio e temporali solo con ICON 2I; con ICON-CH e MET Nordic la neve è stimata da temperatura e umidità.`]),
    ]);
    return this.sigKey;
  }

  get isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return;
    this.open_ = true;
    this.wanted = null;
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
    this.stopBuffer();
    this.request++;
    this.pointRequest++;
    this.root.hidden = true;
    this.fitCenter();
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

  /** Con il meteo aperto il centro della mappa sta in mezzo alla parte libera sopra il pannello; chiuso torna a metà. */
  private fitCenter(): void {
    const box = this.o.map.getContainer();
    // Solo se il pannello è un foglio in basso (telefono): sul computer sta di lato e la mappa resta dov'è.
    const sheet = this.root.offsetWidth >= box.clientWidth * 0.9;
    // Almeno 120 px di mappa sopra il pannello.
    const want = this.open_ && sheet ? Math.min(this.root.offsetHeight, box.clientHeight - 120) : 0;
    if (Math.abs(want - this.padding) < 3) return;
    this.padding = want;
    this.cross.style.marginTop = `${-13 - want / 2}px`;
    this.o.map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: want }, duration: 250 });
  }

  /** Cambiando modello si resta, se c'è, sullo stesso giorno e alla stessa ora (altrimenti sulla più vicina). */
  private keepTime(): void {
    this.wanted ??= this.days[this.day]?.steps[this.hour]?.time.getTime() ?? null;
  }

  private expand(on: boolean): void {
    this.expanded = on;
    this.detail.hidden = !on;
    this.root.classList.toggle('expanded', on);
    this.grip.setAttribute('aria-expanded', String(on));
    this.fitCenter();
    if (on) void this.loadPoint();
  }

  /** Modelli che coprono il centro della vista; true se quello scelto non va più bene ed è cambiato. */
  private pickModels(): boolean {
    const c = this.o.map.getCenter();
    const here = modelsAt(c.lng, c.lat);
    const keep = here.some((m) => m.id === this.model.id);
    if (!keep) {
      this.model = here[0];
      this.keepTime();
    }
    if (this.select.dataset.list !== here.map((m) => m.id).join()) {
      this.select.dataset.list = here.map((m) => m.id).join();
      this.select.replaceChildren(...here.map((m) => h('option', { value: m.id }, [m.label])));
    }
    this.select.value = this.model.id;
    return !keep;
  }

  /** Scorre le ore, di giorno in giorno; la successiva parte quando le tessere di quella corrente sono arrivate. */
  private play(): void {
    if (!this.flat.length) return;
    if (this.position() >= this.flat.length - 1) this.goTo(0);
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
        if (this.position() >= this.flat.length - 1) return this.stop();
        this.goTo(this.position() + 1);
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
    const depth = this.modeButtons.get('depth')!;
    depth.hidden = !this.model.depth;
    if (!this.model.depth && this.mode === 'depth') this.setMode('forecast');
    const req = ++this.request;
    this.when.textContent = 'Carico il meteo…';
    this.tabs.replaceChildren();
    this.snowRamp.textContent = this.model.snow ? 'acqua equivalente' : 'non distinta';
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
      this.stopBuffer();
      this.renderDays();
      const wanted = this.wanted;
      this.wanted = null;
      if (wanted === null) this.setDay(this.day ? Math.min(this.day, days.length - 1) : today);
      else {
        const gap = (s: { time: Date }): number => Math.abs(s.time.getTime() - wanted);
        const all = days.flatMap((d, day) => d.steps.map((s, hour) => ({ day, hour, gap: gap(s) })));
        const best = all.reduce((a, b) => (b.gap < a.gap ? b : a));
        this.day = best.day;
        this.setHour(best.hour);
      }
      void this.loadPoint();
    } catch (e) {
      if (req !== this.request) return;
      this.when.textContent = `Meteo non disponibile (${e instanceof Error ? e.message : String(e)})`;
      this.o.layers.hide();
    }
  }

  private renderDays(): void {
    this.flat = this.days.flatMap((d, day) => d.steps.map((s, hour) => ({ day, hour, ...s })));
    const now = Date.now();
    const today = localDate(new Date(now));
    const yesterday = localDate(new Date(now - 86_400_000));
    const name = (date: string): string => (date === today ? 'oggi' : date === yesterday ? 'ieri' : dayName(date));
    this.tabs.replaceChildren(...this.days.map((d, k) => h('button', { type: 'button', class: 'meteo-day', 'aria-pressed': 'false', onclick: () => this.setDay(k, true) }, [name(d.date)])));
    this.timeline.setSteps(this.flat.map((s) => s.time));
    this.paintDaylight();
    this.paintBuffer();
  }

  private markDay(): void {
    Array.from(this.tabs.children).forEach((b, k) => b.setAttribute('aria-pressed', String(k === this.day)));
    this.tabs.children[this.day]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** `fromTab`: giorno scelto con la sua linguetta, si parte dall'alba. All'apertura, oggi parte da adesso. */
  private setDay(i: number, fromTab = false): void {
    this.stop();
    this.day = i;
    const steps = this.days[i].steps;
    const now = Date.now();
    const c = this.o.map.getCenter();
    const dawn = steps.findIndex((s) => lightAt(s.time, c.lat, c.lng) !== 'notte');
    // Notte polare o giorno senza ore chiare nei dati: mezzogiorno.
    const morning = dawn >= 0 ? dawn : steps.findIndex((s) => s.time.getHours() >= 12);
    const from = !fromTab && this.days[i].date === localDate(new Date(now)) ? steps.findIndex((s) => s.time.getTime() >= now - 3_600_000) : morning;
    this.setHour(Math.max(0, from));
  }

  /** Posizione dell'ora mostrata nella fila di tutte le ore. */
  private position(): number {
    return this.flat.findIndex((s) => s.day === this.day && s.hour === this.hour);
  }

  private goTo(index: number): void {
    const s = this.flat[index];
    if (!s) return;
    this.day = s.day;
    this.setHour(s.hour);
  }

  private writeWhen(index: number): void {
    const s = this.flat[index];
    if (!s) return;
    const past = s.time.getTime() < Date.now() - 3_600_000 ? ' · passato' : '';
    const c = this.o.map.getCenter();
    const light = lightAt(s.time, c.lat, c.lng);
    this.when.textContent = `${dayName(this.days[s.day].date)}, ore ${String(s.time.getHours()).padStart(2, '0')}:00${light === 'giorno' ? '' : ` · ${light}`}${past}`;
  }

  private stopBuffer(): void {
    this.buffering?.abort();
    this.buffering = null;
    this.paintBuffer();
  }

  /** Ciò che era scaricato non vale più se cambiano modello, zona o frecce. */
  private checkBuffer(): void {
    if (this.bufferKey === this.o.layers.dataKey) return;
    this.buffering?.abort();
    this.buffering = null;
    this.bufferKey = this.o.layers.dataKey;
    this.buffered.clear();
  }

  private markBuffered(file: string): void {
    this.checkBuffer();
    this.buffered.add(file);
    this.paintBuffer();
  }

  /** Scarica le ore da quella mostrata in avanti (le prossime 16), quattro alla volta; con «risparmio dati» solo tre. */
  private async fillBuffer(): Promise<void> {
    this.checkBuffer();
    if (this.buffering) return;
    const run = (this.buffering = new AbortController());
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const taken = new Set<string>();
    const next = () => {
      const from = Math.max(0, this.position());
      return this.flat.slice(from, from + (saving ? 4 : 17)).find((s) => !this.buffered.has(s.file) && !taken.has(s.file));
    };
    const worker = async (): Promise<void> => {
      for (let s = next(); s && !run.signal.aborted; s = next()) {
        taken.add(s.file);
        // Precedenza all'ora sullo schermo (es. cursore spostato più avanti di quanto è pronto).
        while (this.loading && !run.signal.aborted) await new Promise((done) => window.setTimeout(done, 100));
        try {
          await this.o.layers.prefetch(s.file, run.signal);
        } catch {
          // Si caricherà quando serve; non si segna come pronta.
          continue;
        }
        if (!run.signal.aborted) this.markBuffered(s.file);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_HOURS }, worker));
    if (this.buffering === run) this.buffering = null;
  }

  private paintBuffer(): void {
    if (this.flat.length) this.timeline.setReady(this.flat.map((s) => this.buffered.has(s.file)));
  }

  /** Fasce di giorno e notte sulla timeline, per il centro della vista. */
  private paintDaylight(): void {
    const c = this.o.map.getCenter();
    this.timeline.setLight(c.lat, c.lng);
  }

  private setHour(i: number): void {
    this.hour = i;
    const s = this.days[this.day]?.steps[this.hour];
    if (!s) return;
    const at = this.position();
    this.timeline.select(at);
    this.writeWhen(at);
    this.markDay();
    this.renderDetail();
    void this.o.layers.show(this.model, s.base, this.mode === 'fresh' ? this.ahead(s.time) : []);
    void this.follow();
  }

  /** Dice se l'ora scelta è ancora in arrivo o è asciutta, poi prepara quella dopo. */
  private async follow(): Promise<void> {
    const mine = ++this.shown;
    this.status.textContent = this.wind ? 'Carico pioggia, neve, nuvole e vento…' : 'Carico pioggia, neve e nuvole…';
    this.status.classList.add('busy');
    this.loading = true;
    this.writeHere(null);
    await this.o.layers.ready();
    const c = this.o.map.getCenter();
    const [wet, here] = await Promise.all([this.o.layers.wet(), this.o.layers.valuesAt(c.lng, c.lat)]);
    if (mine !== this.shown || !this.open_) return;
    this.status.classList.remove('busy');
    this.loading = false;
    this.writeHere(here);
    if (this.mode === 'depth' || this.mode === 'fresh') {
      const cm = await this.o.layers.snowAt(c.lng, c.lat);
      if (mine !== this.shown) return;
      const value = cm === null ? 'non disponibile' : `${this.mode === 'fresh' ? 'circa ' : ''}${Math.round(cm).toLocaleString('it-IT')} cm`;
      this.status.textContent = this.mode === 'depth' ? `Neve al suolo al centro: ${value}` : `Neve fresca al centro nelle ${FRESH_HOURS} h seguenti: ${value}`;
    } else this.status.textContent = wet === false ? 'Nessuna pioggia né neve attorno al centro della vista' : '';
    const shownStep = this.days[this.day]?.steps[this.hour];
    if (shownStep) this.markBuffered(shownStep.file);
    void this.fillBuffer();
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
