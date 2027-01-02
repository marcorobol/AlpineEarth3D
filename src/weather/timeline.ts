/**
 * Timeline continua delle ore di previsione, su tutti i giorni: scorre lei sotto il cursore fisso al centro. Sopra, le
 * fasce di giorno e notte; sotto, le ore già scaricate.
 */
import { h } from '../ui/dom';
import { daylightGradient } from './daylight';

export const HOUR_PX = 24;
const HOUR_MS = 3_600_000;
/** Attesa dopo l'ultimo scorrimento prima di agganciare l'ora e caricarla. */
const SETTLE_MS = 180;

export const xOf = (time: number, start: number): number => ((time - start) / HOUR_MS) * HOUR_PX;

/** Indice dell'istante più vicino (`times` crescenti); i passi possono essere di 1, 3 o 6 ore. */
export function nearestIndex(times: number[], time: number): number {
  let best = 0;
  for (let i = 1; i < times.length; i++) {
    if (Math.abs(times[i] - time) > Math.abs(times[best] - time)) break;
    best = i;
  }
  return best;
}

export interface TimelineOptions {
  /** L'ora sotto il cursore cambia mentre si scorre (solo per scriverla). */
  onMove(index: number): void;
  /** Lo scorrimento è finito su quest'ora. */
  onPick(index: number): void;
  /** L'utente ha toccato la timeline (ferma la riproduzione). */
  onGrab(): void;
  label(time: Date): string;
  dayLabel(time: Date): string;
}

export class Timeline {
  readonly root: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly track: HTMLElement;
  private readonly light: HTMLElement;
  private readonly ready: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly now: HTMLElement;
  private times: number[] = [];
  private index = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private touching = false;

  constructor(private readonly o: TimelineOptions) {
    this.light = h('i', { class: 'meteo-tl-light' });
    this.marks = h('div', { class: 'meteo-tl-marks' });
    this.ready = h('i', { class: 'meteo-tl-ready' });
    this.now = h('i', { class: 'meteo-tl-now', title: 'Adesso' }, [h('span', {}, ['adesso'])]);
    this.track = h('div', { class: 'meteo-tl-track' }, [this.light, this.marks, this.ready, this.now]);
    this.scroller = h('div', { class: 'meteo-tl-scroll', tabindex: '0', role: 'slider', 'aria-label': 'Ora della previsione' }, [this.track]);
    this.root = h('div', { class: 'meteo-tl' }, [this.scroller, h('span', { class: 'meteo-tl-cursor', 'aria-hidden': 'true' })]);
    this.scroller.addEventListener('scroll', () => this.scrolled());
    this.scroller.addEventListener('touchstart', () => ((this.touching = true), o.onGrab()), { passive: true });
    const release = (): void => {
      this.touching = false;
      this.later();
    };
    this.scroller.addEventListener('touchend', release);
    this.scroller.addEventListener('touchcancel', release);
    // Con il mouse: trascinare, o la rotella.
    this.scroller.addEventListener('wheel', (e) => {
      e.preventDefault();
      o.onGrab();
      this.scroller.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    });
    this.scroller.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      o.onGrab();
      const from = e.clientX;
      const start = this.scroller.scrollLeft;
      let moved = false;
      this.scroller.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent): void => {
        moved ||= Math.abs(m.clientX - from) > 3;
        this.scroller.scrollLeft = start - (m.clientX - from);
      };
      const up = (u: PointerEvent): void => {
        this.scroller.removeEventListener('pointermove', move);
        this.scroller.removeEventListener('pointerup', up);
        // Un clic senza trascinare porta lì il cursore.
        if (moved) return;
        const box = this.scroller.getBoundingClientRect();
        this.scroller.scrollLeft = start + (u.clientX - box.left - box.width / 2);
      };
      this.scroller.addEventListener('pointermove', move);
      this.scroller.addEventListener('pointerup', up);
    });
    this.scroller.addEventListener('keydown', (e) => {
      const to = e.key === 'ArrowRight' ? this.index + 1 : e.key === 'ArrowLeft' ? this.index - 1 : null;
      if (to === null || to < 0 || to >= this.times.length) return;
      e.preventDefault();
      o.onGrab();
      this.select(to);
      o.onPick(to);
    });
    // Cambiando larghezza (rotazione, finestra) il cursore resta sulla sua ora.
    new ResizeObserver(() => this.select(this.index)).observe(this.scroller);
  }

  setSteps(times: Date[]): void {
    this.times = times.map((t) => t.getTime());
    if (!times.length) return;
    const start = this.times[0];
    this.track.style.width = `${xOf(this.times[this.times.length - 1], start)}px`;
    this.marks.replaceChildren(
      ...times.map((t) => {
        const hour = t.getHours();
        const mark = h('span', { class: hour === 0 ? 'day' : hour % 3 === 0 ? 'hour' : 'tick' }, hour === 0 ? [this.o.dayLabel(t)] : hour % 3 === 0 ? [String(hour).padStart(2, '0')] : []);
        mark.style.left = `${xOf(t.getTime(), start)}px`;
        return mark;
      }),
    );
  }

  /** Il segno di «adesso», se cade tra le ore mostrate. */
  markNow(time: number = Date.now()): void {
    const inside = this.times.length > 0 && time >= this.times[0] && time <= this.times[this.times.length - 1];
    this.now.hidden = !inside;
    if (inside) this.now.style.left = `${xOf(time, this.times[0])}px`;
  }

  /** Fasce di giorno, crepuscolo e notte per il punto guardato. */
  setLight(lat: number, lng: number): void {
    if (this.times.length) this.light.style.background = daylightGradient(new Date(this.times[0]), new Date(this.times[this.times.length - 1]), lat, lng, 0);
  }

  /** Un tratto per ogni ora già scaricata. */
  setReady(flags: boolean[]): void {
    const start = this.times[0];
    const width = xOf(this.times[this.times.length - 1], start);
    const stops = flags.flatMap((on, i) => {
      const from = i ? (xOf(this.times[i - 1], start) + xOf(this.times[i], start)) / 2 : 0;
      const to = i < flags.length - 1 ? (xOf(this.times[i], start) + xOf(this.times[i + 1], start)) / 2 : width;
      const color = on ? '#e06c7d' : 'rgba(29, 42, 54, 0.12)';
      return [`${color} ${from}px`, `${color} ${to}px`];
    });
    this.ready.style.background = stops.length ? `linear-gradient(90deg, ${stops.join(', ')})` : 'none';
  }

  /** Porta l'ora `index` sotto il cursore. */
  /** Lo scorrimento è della riproduzione: non è una scelta dell'utente. */
  private gliding = false;

  /** Il cursore a un istante fra due ore, durante la riproduzione, senza sceglierne una. */
  glide(time: number): void {
    if (!this.times.length) return;
    this.gliding = true;
    this.scroller.scrollLeft = xOf(time, this.times[0]);
  }

  release(): void {
    this.gliding = false;
  }

  select(index: number): void {
    if (!this.times.length) return;
    this.gliding = false;
    this.index = Math.min(this.times.length - 1, Math.max(0, index));
    this.scroller.scrollLeft = xOf(this.times[this.index], this.times[0]);
    this.describe();
  }

  private describe(): void {
    this.scroller.setAttribute('aria-valuemin', '0');
    this.scroller.setAttribute('aria-valuemax', String(this.times.length - 1));
    this.scroller.setAttribute('aria-valuenow', String(this.index));
    this.scroller.setAttribute('aria-valuetext', this.o.label(new Date(this.times[this.index])));
    this.markNow();
  }

  private scrolled(): void {
    if (!this.times.length || this.gliding) return;
    const at = nearestIndex(this.times, this.times[0] + (this.scroller.scrollLeft / HOUR_PX) * HOUR_MS);
    // Uno spostamento fatto da `select` arriva qui con l'ora già giusta.
    if (at === this.index) return;
    this.index = at;
    this.describe();
    this.o.onMove(at);
    this.later();
  }

  private later(): void {
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      if (this.touching) return;
      this.select(this.index);
      this.o.onPick(this.index);
    }, SETTLE_MS);
  }
}
