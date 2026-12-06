import { h, svg } from './dom';
import { ICON } from './icons';

export interface RailCallbacks {
  zoomBy(delta: number): void;
  rotateBy(deg: number): void;
  resetNorth(): void;
  setPitch(deg: number): void;
  locate(): void;
}

/** Colonna di controlli a destra: zoom, rotazione/bussola, inclinazione. Il rilievo è sempre in scala reale. */
export class ControlRail {
  readonly root: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly pitch: HTMLInputElement;
  private readonly pitchOut: HTMLElement;
  private readonly locateBtn: HTMLButtonElement;

  constructor(cb: RailCallbacks, initial: { pitch: number }) {
    const btn = (label: string, icon: string, onclick: () => void): HTMLButtonElement =>
      h('button', { type: 'button', class: 'rail-btn', title: label, 'aria-label': label, onclick }, [svg(icon)]);

    this.needle = h('button', { type: 'button', class: 'compass', title: 'Orienta a nord', 'aria-label': 'Orienta a nord', onclick: cb.resetNorth }, [
      svg(ICON.compass),
    ]);

    this.pitch = h('input', { type: 'range', min: 0, max: 85, step: 1, value: initial.pitch, class: 'vslider', 'aria-label': 'Inclinazione' });
    this.pitch.addEventListener('input', () => cb.setPitch(+this.pitch.value));
    this.pitchOut = h('output', { class: 'rail-value' });
    this.locateBtn = btn('Mostra la mia posizione', ICON.locate, cb.locate);
    this.locateBtn.classList.add('locate-btn');
    this.locateBtn.setAttribute('aria-pressed', 'false');

    this.root = h('nav', { class: 'rail', 'aria-label': 'Navigazione' }, [
      h('div', { class: 'rail-group' }, [btn('Avvicina', ICON.plus, () => cb.zoomBy(1)), btn('Allontana', ICON.minus, () => cb.zoomBy(-1))]),
      h('div', { class: 'rail-group' }, [this.locateBtn]),
      h('div', { class: 'rail-group' }, [
        btn('Ruota a sinistra', ICON.rotL, () => cb.rotateBy(-30)),
        this.needle,
        btn('Ruota a destra', ICON.rotR, () => cb.rotateBy(30)),
      ]),
      h('div', { class: 'rail-group slider-group', title: 'Inclinazione della vista' }, [
        h('span', { class: 'rail-label' }, ['Incl.']),
        this.pitch,
        this.pitchOut,
      ]),
    ]);
  }

  /** Stato del pulsante posizione: spento, in attesa del dispositivo, attivo. */
  setLocate(state: 'off' | 'locating' | 'on'): void {
    this.locateBtn.dataset.state = state;
    this.locateBtn.setAttribute('aria-pressed', String(state !== 'off'));
    const label = state === 'on' ? 'Centra sulla mia posizione (di nuovo: disattiva)' : state === 'locating' ? 'Ricerca della posizione…' : 'Mostra la mia posizione';
    this.locateBtn.title = label;
    this.locateBtn.setAttribute('aria-label', label);
  }

  update(bearing: number, pitch: number): void {
    (this.needle.firstElementChild as SVGElement).style.transform = `rotate(${-bearing}deg)`;
    if (document.activeElement !== this.pitch) this.pitch.value = String(Math.round(pitch));
    this.pitchOut.textContent = `${Math.round(pitch)}°`;
  }
}
