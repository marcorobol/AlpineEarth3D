import { h, svg } from './dom';
import { ICON } from './icons';

export interface RailCallbacks {
  zoomBy(delta: number): void;
  rotateBy(deg: number): void;
  resetNorth(): void;
  setPitch(deg: number): void;
}

/** Colonna di controlli a destra: zoom, rotazione/bussola, inclinazione. Il rilievo è sempre in scala reale. */
export class ControlRail {
  readonly root: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly pitch: HTMLInputElement;
  private readonly pitchOut: HTMLElement;

  constructor(cb: RailCallbacks, initial: { pitch: number }) {
    const btn = (label: string, icon: string, onclick: () => void): HTMLButtonElement =>
      h('button', { type: 'button', class: 'rail-btn', title: label, 'aria-label': label, onclick }, [svg(icon)]);

    this.needle = h('button', { type: 'button', class: 'compass', title: 'Orienta a nord', 'aria-label': 'Orienta a nord', onclick: cb.resetNorth }, [
      svg(ICON.compass),
    ]);

    this.pitch = h('input', { type: 'range', min: 0, max: 85, step: 1, value: initial.pitch, class: 'vslider', 'aria-label': 'Inclinazione' });
    this.pitch.addEventListener('input', () => cb.setPitch(+this.pitch.value));
    this.pitchOut = h('output', { class: 'rail-value' });

    this.root = h('nav', { class: 'rail', 'aria-label': 'Navigazione' }, [
      h('div', { class: 'rail-group' }, [btn('Avvicina', ICON.plus, () => cb.zoomBy(1)), btn('Allontana', ICON.minus, () => cb.zoomBy(-1))]),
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

  update(bearing: number, pitch: number): void {
    (this.needle.firstElementChild as SVGElement).style.transform = `rotate(${-bearing}deg)`;
    if (document.activeElement !== this.pitch) this.pitch.value = String(Math.round(pitch));
    this.pitchOut.textContent = `${Math.round(pitch)}°`;
  }
}
