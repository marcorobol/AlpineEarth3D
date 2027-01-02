import type * as maplibregl from 'maplibre-gl';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { byDay, fetchForecast, POINT_VARS, weatherSymbol, type Day, pointModelNote } from './openMeteo';
import { RAIN_BREAKS, RAIN_COLORS, SNOW_COLORS, type MeteoLayers, type MeteoMode } from './meteoLayers';
import { isView, VIEWS } from './views';
import { DEPTH_CM, FRESH_CM, FRESH_HOURS, freshReach, SNOW_SCALE } from './snow';
import { DATA_URL, localDate, MODELS, modelsAt, runsOfDay, stepsByDay, type DaySteps, type Latest, type Model, drawsOnTerrain } from './maps';
import type { MapFocus } from './focus';
import { DOTS, MIX_M, type DotKind } from './phaseTiles';
import { HEAVY_MM, LOW_CLOUD, MODERATE_MM, STORM_CAPE, WEATHER_KEY } from './significant';
import { lightAt } from './daylight';
import { Timeline } from './timeline';

const CACHE_MS = 30 * 60_000;
/** Da km/h a nodi. */
const knots = (kmh: number): number => Math.round(kmh / 1.852);
const WIND_KEY = 'ae3d-meteo-wind-overlay';
const MODE_KEY = 'ae3d-meteo-mode';
const MODES: [MeteoMode, string][] = [
  ['significant', 'Significativo'],
  ['forecast', 'Pioggia e nuvole'],
  ['wind', 'Vento'],
  ['gusts', 'Raffiche'],
  ['temperature', 'Temperatura'],
  ['freezing', 'Zero termico'],
  ['snowline', 'Quota neve'],
  ['depth', 'Neve al suolo'],
  ['fresh', `Neve ${FRESH_HOURS} h`],
  ['lowcloud', 'Nubi basse'],
  ['storms', 'Temporali'],
];
/** Il modello ha i dati della vista. */
const offers = (model: Model, mode: MeteoMode): boolean => (isView(mode) ? VIEWS[mode].in(model) : mode !== 'depth' || Boolean(model.depth));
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
const swatch = (color: readonly number[]): HTMLElement => h('i', { style: `background:rgb(${color[0]} ${color[1]} ${color[2]})` });
/** Voce di legenda: uno o più quadretti e il nome. */
const entry = (colors: readonly (readonly number[])[], label: string): HTMLElement => h('span', {}, [...colors.map(swatch), label]);
/** Nebbia e nubi basse, dove si disegnano a puntini sopra il resto: i colori dei puntini. */
const DOTTED: Record<string, DotKind[]> = { 'nebbia, gelata': ['fog', 'freezing'], 'nubi basse': ['low'] };
const dotted = (kinds: DotKind[], label: string): HTMLElement => h('span', {}, [...kinds.map((k) => h('i', { class: 'dotted', style: `color:${DOTS[k].fill}` })), label]);
const relative = (time: Date): string => {
  const day = (offset: number): string => localDate(new Date(Date.now() + offset * 86_400_000));
  const d = localDate(time);
  return d === day(0) ? 'oggi' : d === day(-1) ? 'ieri' : d === day(1) ? 'domani' : '';
};

/**
 * Pannello del meteo. Chiuso a metà: timeline delle ore, scelta della vista e legenda, con la mappa in vista. Alzato:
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
  private windRow!: HTMLElement;
  private readonly status: HTMLElement;
  private shown = 0;
  /** Istante da ritrovare nel modello appena scelto. */
  private wanted: number | null = null;
  /** File già scaricati per `bufferKey` (modello, zona, vista). */
  private buffered = new Set<string>();
  private bufferKey = '';
  private buffering: AbortController | null = null;
  /** L'ora guardata sta ancora arrivando: nessun nuovo scaricamento in anticipo. */
  private loading = false;
  /** Margine in basso dato alla mappa quanto è alto il pannello, perché il centro (la croce) resti in vista. */
  private padding = 0;
  private cross!: HTMLElement;
  private mode: MeteoMode = MODES.find(([m]) => m === localStorage.getItem(MODE_KEY))?.[0] ?? 'significant';
  private readonly modeButtons = new Map<MeteoMode, HTMLButtonElement>();
  private readonly legend: HTMLElement;
  /** Ora da mostrare mentre la timeline scorre (la più recente). */
  private liveNext: number | null = null;
  private liveBusy = false;
  private readonly detail: HTMLElement;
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
      onMove: (i) => {
        this.writeWhen(i);
        this.follow3d(i);
      },
      onPick: (i) => this.goTo(i),
      onGrab: () => this.stop(),
      label: (t) => `${dayName(localDate(t))}, ore ${t.getHours()}`,
      dayLabel: (t) => [relative(t), dayName(localDate(t))].filter(Boolean).join(' '),
    });
    this.playBtn = h('button', { type: 'button', class: 'meteo-play', 'aria-label': 'Riproduci le ore', onclick: () => (this.playing ? this.stop() : this.play()) }, ['▶']);
    this.legend = h('div', { class: 'meteo-sig-key' });
    this.status = h('div', { class: 'meteo-status', role: 'status' });
    this.detail = h('div', { class: 'meteo-detail', hidden: true });
    const model = h('select', { class: 'meteo-model', 'aria-label': 'Modello' }, []);
    this.select = model;
    model.addEventListener('change', () => {
      this.model = MODELS.find((m) => m.id === model.value) ?? MODELS[0];
      this.keepTime();
      void this.loadTimes();
    });
    // La maniglia è un pulsante (tocco, clic o Invio); tutta la testata si trascina.
    const grip = h('button', { type: 'button', class: 'meteo-grip', 'aria-label': 'Previsione oraria: alza o abbassa il pannello', 'aria-expanded': 'false' });
    this.grip = grip;
    const head = h('div', { class: 'meteo-top' }, [
      grip,
      h('div', { class: 'meteo-head' }, [this.when, model, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi il meteo', onclick: () => this.close() }, [svg(ICON.close)])]),
    ]);
    this.root = h('section', { class: 'meteo-panel', 'aria-label': 'Meteo', hidden: true }, [head, h('div', { class: 'meteo-time' }, [this.playBtn, this.timeline.root]), this.modeRow(), this.status, this.legend, this.detail]);
    this.drag(head, grip);
    o.layers.onWind = () => {
      if (this.open_ && !this.loading && this.o.layers.windShown) this.status.textContent = this.windText();
    };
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

  /** Ore tra il passo e il precedente (per il primo, fino al successivo). */
  private stepHours(file: string): number {
    const i = this.flat.findIndex((s) => s.file === file);
    const [a, b] = i > 0 ? [this.flat[i - 1], this.flat[i]] : [this.flat[i], this.flat[i + 1]];
    return a && b ? Math.max(1, Math.round((b.time.getTime() - a.time.getTime()) / 3_600_000)) : 1;
  }

  /** File delle ore nelle 24 che seguono `from`. */
  private ahead(from: Date): string[] {
    const end = from.getTime() + FRESH_HOURS * 3_600_000;
    return this.flat.filter((s) => s.time.getTime() > from.getTime() && s.time.getTime() <= end).map((s) => s.file);
  }

  /** Le viste della mappa, una alla volta. */
  /** La spunta «vento», dentro il bottone del tempo significativo: le scie sopra. */
  private windToggle(): HTMLElement {
    const input = h('input', { type: 'checkbox', checked: localStorage.getItem(WIND_KEY) === '1', 'aria-label': 'Con il vento (scie)' });
    this.o.layers.setWindOverlay(input.checked);
    input.addEventListener('change', () => {
      localStorage.setItem(WIND_KEY, input.checked ? '1' : '0');
      this.o.layers.setWindOverlay(input.checked);
      this.goTo(this.position());
    });
    return h('label', { class: 'meteo-wind-toggle' }, [input, 'vento']);
  }

  private modeRow(): HTMLElement {
    return h('div', { class: 'meteo-modes', role: 'group', 'aria-label': 'Cosa mostra la mappa' }, MODES.map(([mode, label]) => {
      const b = h('button', { type: 'button', class: 'meteo-signs', 'aria-pressed': 'false', onclick: () => this.setMode(mode, true) }, [label]);
      this.modeButtons.set(mode, b);
      if (mode !== 'significant') return b;
      return h('span', { class: 'meteo-chip' }, [b, (this.windRow = this.windToggle())]);
    }));
  }

  private setMode(mode: MeteoMode, byUser = false): void {
    this.mode = mode;
    this.windRow.hidden = mode !== 'significant';
    if (byUser) localStorage.setItem(MODE_KEY, mode);
    for (const [m, b] of this.modeButtons) b.setAttribute('aria-pressed', String(m === mode));
    if (byUser) this.modeButtons.get(mode)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.paintLegend();
    this.o.layers.setMode(mode);
    if (!this.days.length) return;
    this.paintSteps();
    // Passando a «Neve 24 h» da un'ora troppo avanti si torna all'ultima che ha tutte le 24 ore.
    if (byUser) this.goTo(Math.min(this.position(), this.reach - 1));
  }

  /** Ore che la timeline lascia scegliere (con «Neve 24 h» si ferma 24 ore prima della fine del modello). */
  private get reach(): number {
    return this.mode === 'fresh' ? freshReach(this.flat.map((s) => s.time)) : this.flat.length;
  }

  private paintSteps(): void {
    this.timeline.setSteps(this.flat.slice(0, this.reach).map((s) => s.time));
    this.paintDaylight();
    this.paintBuffer();
  }

  /** «Neve 24 h» solo se da adesso il modello ha ancora tutte le 24 ore. */
  private offerFresh(): void {
    const fits = (this.flat.at(-1)?.time.getTime() ?? 0) - Date.now() >= FRESH_HOURS * 3_600_000;
    this.modeButtons.get('fresh')!.hidden = !fits;
    if (!fits && this.mode === 'fresh') this.setMode('significant');
  }

  /** Stessa forma per tutte le viste: quadretti di colore con il loro nome, e sotto una riga che spiega. */
  private paintLegend(): void {
    const num = (v: number): string => v.toLocaleString('it-IT');
    const scale = (colors: readonly (readonly number[])[], breaks: number[]): HTMLElement[] => colors.map((c, i) => entry([c], `${num(breaks[i])}${i === colors.length - 1 ? '+' : ''}`));
    const [items, note]: [HTMLElement[], string] = isView(this.mode)
      ? [scale(VIEWS[this.mode].colors, VIEWS[this.mode].breaks), this.mode === 'wind' || this.mode === 'gusts' ? `${VIEWS[this.mode].note} Le stesse soglie in nodi: ${VIEWS[this.mode].breaks.map(knots).join(', ')}.` : VIEWS[this.mode].note]
      : this.mode === 'significant'
        ? [WEATHER_KEY.map((k) => (drawsOnTerrain(this.model) && DOTTED[k.label] ? dotted(DOTTED[k.label], k.label) : entry(k.colors, k.label))), `Dal più debole al più forte: pioggia e neve moderate da ${MODERATE_MM} mm/h, forti da ${HEAVY_MM}. Sereno trasparente; nubi basse da ${LOW_CLOUD}%. ${this.model.codes ? 'Nebbia, gelicidio e temporali dal codice del tempo del modello.' : this.model.convection ? `Temporali stimati: CAPE da ${STORM_CAPE} J/kg con pioggia moderata; nebbia e gelicidio non disponibili.` : 'Nubi basse, nebbia, gelicidio e temporali non disponibili con questo modello.'}${this.model.heights ? ` Neve sopra la quota neve sul terreno (mista entro ${MIX_M} m): nostra elaborazione.` : this.model.snow ? '' : ' Neve stimata da temperatura e umidità.'}`]
        : this.mode === 'depth'
          ? [scale(SNOW_SCALE, DEPTH_CM), 'Spessore al suolo in cm, secondo il modello: in montagna può essere molto diverso dalla neve vera.']
          : this.mode === 'fresh'
            ? [scale(SNOW_SCALE, FRESH_CM), `Neve che cade nelle ${FRESH_HOURS} ore dopo l’ora scelta, in cm (1 mm d’acqua ≈ 1 cm): senza assestamento, vento e fusione.`]
            : [
                [entry([[206, 212, 222], [160, 170, 186], [112, 126, 150]], 'nuvole'), entry(RAIN_COLORS, 'pioggia'), ...(this.model.snow ? [entry(SNOW_COLORS, 'neve')] : [])],
                `Dal più debole al più forte: nuvole dal 10 al 100%, pioggia${this.model.snow ? ' e neve' : ''} da ${num(RAIN_BREAKS[0])} a ${RAIN_BREAKS.at(-1)}+ mm/h.${this.model.snow ? '' : ' Questo modello non distingue la neve.'}`,
              ];
    this.legend.replaceChildren(...items, h('small', {}, [note]));
  }

  /**
   * Mentre la timeline scorre la mappa la segue: un'ora alla volta, e finita quella si passa all'ultima raggiunta
   * (quelle saltate non si caricano). La neve fresca, che somma 24 ore, aspetta che lo scorrimento finisca.
   */
  private follow3d(index: number): void {
    if (this.mode === 'fresh') return;
    this.liveNext = index;
    if (this.liveBusy) return;
    this.liveBusy = true;
    void (async () => {
      while (this.liveNext !== null && this.open_) {
        const s = this.flat[this.liveNext];
        this.liveNext = null;
        if (!s) continue;
        void this.o.layers.show(this.model, s.base, [], s.file, this.stepHours(s.file));
        await this.o.layers.drawn(1500);
      }
      this.liveBusy = false;
    })();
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
    this.paintLegend();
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
    if (this.position() >= this.reach - 1) this.goTo(0);
    this.playing = true;
    this.playBtn.textContent = '❚❚';
    this.playBtn.setAttribute('aria-label', 'Ferma');
    const run = ++this.run;
    void (async () => {
      for (;;) {
        await this.o.layers.ready();
        if (run !== this.run) return;
        if (this.position() >= this.reach - 1) return this.stop();
        // Dove si può, l'ora successiva arriva per gradi; altrimenti si guarda quella mostrata e poi si scatta.
        const next = this.flat[this.position() + 1];
        const shown = this.flat[this.position()];
        const smooth = await this.o.layers.tween(next.file, this.stepHours(next.file), () => run === this.run, (fraction) => {
          // Orologio e cursore avanzano con la mappa.
          const time = shown.time.getTime() + fraction * (next.time.getTime() - shown.time.getTime());
          this.timeline.glide(time);
          this.writeWhen(this.position(), new Date(Math.round(time / 300_000) * 300_000));
        });
        if (!smooth) await new Promise((done) => window.setTimeout(done, 700));
        if (run !== this.run) return;
        this.goTo(this.position() + 1);
      }
    })();
  }

  private stop(): void {
    // Fermata a metà di un passaggio: torna l'ora indicata.
    if (this.playing) {
      this.o.layers.redrawPhase();
      this.timeline.release();
      this.writeWhen(this.position());
    }
    this.run++;
    this.playing = false;
    this.playBtn.textContent = '▶';
    this.playBtn.setAttribute('aria-label', 'Riproduci le ore');
  }

  private async loadTimes(): Promise<void> {
    this.stop();
    for (const [mode, b] of this.modeButtons) b.hidden = !offers(this.model, mode);
    if (!offers(this.model, this.mode)) this.setMode('significant');
    this.paintLegend();
    const req = ++this.request;
    this.when.textContent = 'Carico il meteo…';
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
      this.renderSteps();
      const wanted = this.wanted;
      this.wanted = null;
      if (wanted === null) this.showNow(today);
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

  private renderSteps(): void {
    this.flat = this.days.flatMap((d, day) => d.steps.map((s, hour) => ({ day, hour, ...s })));
    this.offerFresh();
    this.paintSteps();
  }

  /** All'apertura: l'ora di adesso (o la prima di `today`). */
  private showNow(today: number): void {
    this.stop();
    this.day = today;
    const from = this.days[today].steps.findIndex((s) => s.time.getTime() >= Date.now() - 3_600_000);
    this.setHour(Math.max(0, from));
  }

  /** Posizione dell'ora mostrata nella fila di tutte le ore. */
  private position(): number {
    return this.flat.findIndex((s) => s.day === this.day && s.hour === this.hour);
  }

  private goTo(index: number): void {
    const s = this.flat[Math.min(index, this.reach - 1)];
    if (!s) return;
    this.day = s.day;
    this.setHour(s.hour);
  }

  /** `at`: istante fra due ore, durante la riproduzione. */
  private writeWhen(index: number, at?: Date): void {
    const s = this.flat[index];
    if (!s) return;
    const c = this.o.map.getCenter();
    const time = at ?? s.time;
    const light = lightAt(time, c.lat, c.lng);
    const moon = light === 'giorno' ? '' : ' ☾';
    this.when.textContent = `${[relative(time), dayName(localDate(time))].filter(Boolean).join(' ')}, ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}${moon}`;
    this.when.title = light === 'giorno' ? 'giorno' : light;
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
    if (this.flat.length) this.timeline.setReady(this.flat.slice(0, this.reach).map((s) => this.buffered.has(s.file)));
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
    // Un'ora ripresa da un altro modello o vista può essere oltre quelle che si possono scegliere.
    if (this.reach && at >= this.reach) return this.goTo(this.reach - 1);
    this.timeline.select(at);
    this.writeWhen(at);
    this.liveNext = null;
    this.renderDetail();
    void this.o.layers.show(this.model, s.base, this.mode === 'fresh' ? this.ahead(s.time) : [], s.file, this.stepHours(s.file));
    void this.follow();
  }

  /** Il numero al centro della vista: dal solo movimento delle scie la velocità si stima male. */
  private windText(): string {
    if (!this.o.layers.windShown) return '';
    const c = this.o.map.getCenter();
    const w = this.o.layers.windAt(c.lng, c.lat);
    if (!w) return '';
    const side = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'][Math.round(w.from / 45) % 8];
    return `${this.mode === 'gusts' ? 'Raffiche' : 'Vento'} al centro: ${Math.round(w.kmh)} km/h (${knots(w.kmh)} ${knots(w.kmh) === 1 ? 'nodo' : 'nodi'}), da ${side}`;
  }

  /** Dice se l'ora scelta è ancora in arrivo, poi scarica e prepara le successive. */
  private async follow(): Promise<void> {
    const mine = ++this.shown;
    this.status.textContent = 'Carico la mappa…';
    this.status.classList.add('busy');
    this.loading = true;
    await this.o.layers.ready();
    const c = this.o.map.getCenter();
    let text = this.windText();
    if (this.mode === 'forecast' && (await this.o.layers.wet()) === false) text = 'Nessuna pioggia né neve attorno al centro della vista';
    if (this.mode === 'depth' || this.mode === 'fresh') {
      const cm = await this.o.layers.snowAt(c.lng, c.lat);
      const value = cm === null ? 'non disponibile' : `${this.mode === 'fresh' ? 'circa ' : ''}${Math.round(cm).toLocaleString('it-IT')} cm`;
      text = this.mode === 'depth' ? `Neve al suolo al centro: ${value}` : `Neve fresca al centro nelle ${FRESH_HOURS} h seguenti: ${value}`;
    }
    if (mine !== this.shown || !this.open_) return;
    this.status.classList.remove('busy');
    this.loading = false;
    this.status.textContent = text;
    const shownStep = this.days[this.day]?.steps[this.hour];
    if (shownStep) this.markBuffered(shownStep.file);
    void this.fillBuffer();
    const next = this.days[this.day]?.steps[this.hour + 1];
    if (next) await this.o.layers.warm(next.base, next.file);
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
        pointModelNote(p.lat, p.lng),
        'Uscita di un modello, non un bollettino. ',
        h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, ['Weather data by Open-Meteo.com']),
        ' (',
        h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, ['CC BY 4.0']),
        ').',
      ]),
    );
  }
}
