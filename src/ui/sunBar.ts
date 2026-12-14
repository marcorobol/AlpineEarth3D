import { h, svg } from './dom';
import { ICON } from './icons';

/** Passo dell'ora (minuti): il sole si sposta di circa 1,25° ogni 5 minuti, e le tessere d'ombra si riusano. */
export const SUN_STEP_MIN = 5;
/** Millisecondi tra due passi durante la riproduzione (circa 4 passi al secondo: un'ora ogni 3 s). */
const PLAY_INTERVAL_MS = 250;
/** Passi saltati di fila prima di avanzare comunque. */
const MAX_SKIPPED_TICKS = 20;

export interface SunBarCallbacks {
  /** Data (`YYYY-MM-DD`) o ora cambiate dall'utente o dalla riproduzione. */
  onChange(day: string, minutes: number): void;
  /** La mappa ha finito di disegnare l'ora precedente? Durante la riproduzione, se no, il passo si salta (non si accumulano richieste). */
  ready?(): boolean;
  /** La X della timeline: chiudere il simulatore. */
  onClose?(): void;
}

/** `540` → `9:00`. */
export const fmtClock = (min: number): string => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

/**
 * Timeline del simulatore del sole: data, ora tra alba e tramonto, riproduzione e posizione del sole (azimut e
 * altezza). Non calcola nulla da sola: chi la usa le dà alba, tramonto e posizione (`setTimes`, `setSun`).
 */
export class SunBar {
  readonly root: HTMLElement;
  private readonly date: HTMLInputElement;
  private readonly slider: HTMLInputElement;
  private readonly clock: HTMLElement;
  private readonly readout: HTMLElement;
  private readonly rise: HTMLElement;
  private readonly set: HTMLElement;
  private readonly zone: HTMLElement;
  private readonly play: HTMLButtonElement;
  private timer: ReturnType<typeof setInterval> | undefined;
  private sunrise = 0;
  private sunset = 1439;

  constructor(
    day: string,
    minutes: number,
    private readonly cb: SunBarCallbacks,
  ) {
    this.date = h('input', { type: 'date', class: 'sun-date', value: day, 'aria-label': 'Data' });
    this.date.addEventListener('change', () => {
      if (!this.date.value) return;
      this.stop();
      this.cb.onChange(this.date.value, this.minutes);
    });
    this.slider = h('input', { type: 'range', class: 'sun-slider', min: 0, max: 1439, step: SUN_STEP_MIN, value: minutes, 'aria-label': 'Ora' });
    this.slider.addEventListener('input', () => {
      this.stop();
      this.fire();
    });
    this.clock = h('span', { class: 'sun-clock' });
    this.readout = h('span', { class: 'sun-readout' });
    this.rise = h('span', { class: 'sun-rise' });
    this.set = h('span', { class: 'sun-set' });
    this.zone = h('div', { class: 'sun-zone' });
    this.play = h('button', { type: 'button', class: 'sun-play', 'aria-label': 'Riproduci la giornata', title: 'Riproduci la giornata' }, [svg(ICON.play)]);
    this.play.addEventListener('click', () => (this.timer ? this.stop() : this.start()));
    const close = h('button', { type: 'button', class: 'sun-close', 'aria-label': 'Chiudi il simulatore del sole', title: 'Chiudi' }, [svg(ICON.close)]);
    close.addEventListener('click', () => this.cb.onClose?.());
    this.root = h('section', { class: 'sun-bar', 'aria-label': 'Sole e ombre', hidden: true }, [
      this.play,
      h('div', { class: 'sun-main' }, [
        h('div', { class: 'sun-row' }, [this.date, this.clock, this.readout]),
        h('div', { class: 'sun-scale' }, [this.rise, this.slider, this.set]),
        this.zone,
      ]),
      close,
    ]);
    this.setMinutes(minutes);
  }

  get day(): string {
    return this.date.value;
  }

  get minutes(): number {
    return Number(this.slider.value);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.stop();
  }

  /** Alba, tramonto e mezzogiorno solare (minuti dalla mezzanotte) del giorno scelto; senza alba o tramonto (notte polare) tutta la giornata. */
  setTimes(sunrise: number | null, sunset: number | null, noon: number): void {
    const before = Number(this.slider.value); // prima di cambiare i limiti: il browser riporta da solo il valore dentro l'intervallo
    this.sunrise = sunrise ?? 0;
    this.sunset = sunset ?? 1439;
    this.slider.min = String(Math.ceil(this.sunrise / SUN_STEP_MIN) * SUN_STEP_MIN);
    this.slider.max = String(Math.floor(this.sunset / SUN_STEP_MIN) * SUN_STEP_MIN);
    this.rise.textContent = sunrise === null ? '—' : fmtClock(sunrise);
    this.set.textContent = sunset === null ? '—' : fmtClock(sunset);
    // L'ora attuale fuori dalla giornata di luce (es. sera): si va al mezzogiorno solare; dentro resta com'è.
    const lo = Number(this.slider.min);
    const hi = Number(this.slider.max);
    const current = before;
    this.setMinutes(current >= lo && current <= hi ? current : Math.min(hi, Math.max(lo, Math.round(noon / SUN_STEP_MIN) * SUN_STEP_MIN)));
  }

  setDay(day: string): void {
    this.date.value = day;
  }

  setMinutes(minutes: number): void {
    this.slider.value = String(minutes);
    this.clock.textContent = fmtClock(this.minutes);
  }

  /** Riga sul fuso: l'ora della timeline è quella del luogo; se diversa, accanto l'ora equivalente dell'utente. */
  setZone(text: string): void {
    this.zone.textContent = text;
  }

  /** Posizione del sole nell'istante scelto. */
  setSun(azimuth: number, altitude: number): void {
    this.readout.textContent = `azimut ${Math.round(azimuth)}° · altezza ${Math.round(altitude)}°`;
  }

  private fire(): void {
    this.clock.textContent = fmtClock(this.minutes);
    this.cb.onChange(this.day, this.minutes);
  }

  private start(): void {
    // A fine giornata ricomincia dall'alba.
    if (this.minutes >= Number(this.slider.max)) this.setMinutes(Number(this.slider.min));
    this.play.classList.add('playing');
    this.play.replaceChildren(svg(ICON.pause));
    this.play.setAttribute('aria-label', 'Ferma la riproduzione');
    this.play.title = 'Ferma la riproduzione';
    this.fire();
    let skipped = 0;
    this.timer = setInterval(() => {
      // Aspetta le tessere del passo precedente (al massimo 5 s: poi avanza comunque).
      if (this.cb.ready && !this.cb.ready() && ++skipped < MAX_SKIPPED_TICKS) return;
      skipped = 0;
      const next = this.minutes + SUN_STEP_MIN;
      if (next > Number(this.slider.max)) {
        this.stop();
        return;
      }
      this.setMinutes(next);
      this.fire();
    }, PLAY_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.play.classList.remove('playing');
    this.play.replaceChildren(svg(ICON.play));
    this.play.setAttribute('aria-label', 'Riproduci la giornata');
    this.play.title = 'Riproduci la giornata';
  }
}
