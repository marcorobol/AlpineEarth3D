import { h, svg } from './dom';
import { ICON } from './icons';

export interface RailCallbacks {
  zoomBy(delta: number): void;
  rotateBy(deg: number): void;
  resetNorth(): void;
  setPitch(deg: number): void;
  setExaggeration(x: number): void;
}

/** Colonna di controlli a destra: zoom, rotazione/bussola, inclinazione, esagerazione. */
export class ControlRail {
  readonly root: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly pitch: HTMLInputElement;
  private readonly pitchOut: HTMLElement;
  private readonly exag: HTMLInputElement;
  private readonly exagOut: HTMLElement;

  constructor(cb: RailCallbacks, initial: { pitch: number; exaggeration: number }) {
    const btn = (label: string, icon: string, onclick: () => void): HTMLButtonElement =>
      h('button', { type: 'button', class: 'rail-btn', title: label, 'aria-label': label, onclick }, [svg(icon)]);

    this.needle = h('button', { type: 'button', class: 'compass', title: 'Orienta a nord', 'aria-label': 'Orienta a nord', onclick: cb.resetNorth }, [
      svg(ICON.compass),
    ]);

    this.pitch = h('input', { type: 'range', min: 0, max: 85, step: 1, value: initial.pitch, class: 'vslider', 'aria-label': 'Inclinazione' });
    this.pitch.addEventListener('input', () => cb.setPitch(+this.pitch.value));
    this.pitchOut = h('output', { class: 'rail-value' });

    this.exag = h('input', { type: 'range', min: 1, max: 3, step: 0.1, value: initial.exaggeration, class: 'vslider accent', 'aria-label': 'Esagerazione verticale' });
    this.exag.addEventListener('input', () => {
      cb.setExaggeration(+this.exag.value);
      this.showExaggeration(+this.exag.value);
    });
    this.exagOut = h('output', { class: 'rail-value' });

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
      h('div', { class: 'rail-group slider-group', title: 'Esagerazione verticale del terreno (1 = reale)' }, [
        h('span', { class: 'rail-label' }, ['Rilievo']),
        this.exag,
        this.exagOut,
      ]),
    ]);
    this.showExaggeration(initial.exaggeration);
  }

  update(bearing: number, pitch: number): void {
    (this.needle.firstElementChild as SVGElement).style.transform = `rotate(${-bearing}deg)`;
    if (document.activeElement !== this.pitch) this.pitch.value = String(Math.round(pitch));
    this.pitchOut.textContent = `${Math.round(pitch)}°`;
  }

  private showExaggeration(x: number): void {
    this.exagOut.textContent = `×${x.toFixed(1)}`;
    this.exagOut.classList.toggle('warn', x > 1.01);
    this.exag.title = x > 1.01 ? 'Rilievo esagerato: le pendenze appaiono più ripide del reale' : 'Rilievo reale';
  }
}
