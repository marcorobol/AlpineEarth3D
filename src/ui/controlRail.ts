import { h, svg } from './dom';
import { ICON } from './icons';

export interface RailCallbacks {
  zoomBy(delta: number): void;
  resetNorth(): void;
  setPitch(deg: number): void;
  locate(): void;
}

/** Colonna di controlli a destra: zoom, posizione, bussola, inclinazione. Si ruota con i gesti o con Q/E;
 * sotto la bussola gli interruttori dei livelli usati più spesso. Il rilievo è sempre in scala reale. */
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
      h('div', { class: 'rail-group' }, [this.needle]),
      h('div', { class: 'rail-group slider-group', title: 'Inclinazione della vista' }, [
        h('span', { class: 'rail-label' }, ['Incl.']),
        this.pitch,
        this.pitchOut,
      ]),
    ]);
  }

  /**
   * Interruttori a portata di mano (rilievo di edifici e alberi, nomi, curve di livello, ombreggiatura, qualità).
   */
  /** Pulsanti acceso/spento (o a più stati, `RailCycle`), nell'ordine dato; restituisce i pulsanti. */
  addToggles(items: (RailToggle | RailCycle)[]): HTMLButtonElement[] {
    const group = h('div', { class: 'rail-group' }, items.map((it) => {
      if (it.kind === 'cycle') return cycleButton(it);
      const b = h('button', { type: 'button', class: 'rail-btn toggle-btn', title: it.label, 'aria-label': it.label, 'aria-pressed': String(it.on) }, [svg(it.icon)]);
      b.addEventListener('click', async () => {
        const on = b.getAttribute('aria-pressed') !== 'true';
        // Conferma richiesta solo per accendere (es. alta qualità: più dati).
        if (on && it.confirm && !(await it.confirm())) return;
        b.setAttribute('aria-pressed', String(on));
        it.onChange(on);
      });
      return b;
    }));
    this.root.insertBefore(group, this.root.querySelector('.slider-group'));
    return [...group.querySelectorAll('button')] as HTMLButtonElement[];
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

export interface RailToggle {
  kind?: 'toggle';
  label: string;
  icon: string;
  on: boolean;
  onChange(on: boolean): void;
  confirm?: () => Promise<boolean>;
}

/**
 * Pulsante a più stati: ogni clic passa al successivo, in giro. Stato in `data-mode` (il CSS evidenzia la parte
 * dell'icona corrispondente) e `aria-pressed` vero se lo stato non è l'ultimo ("spento"). Per cambiarlo da fuori
 * senza `onChange`: `setCycleMode(button, id)`.
 */
export interface RailCycle {
  kind: 'cycle';
  icon: string;
  modes: readonly { id: string; label: string }[];
  value: string;
  onChange(mode: string): void;
}

const CYCLE_SET = 'rail-cycle-set';

/** Mostra lo stato `id` su un pulsante a più stati (cambiato da un altro controllo), senza chiamare `onChange`. */
export function setCycleMode(button: HTMLButtonElement, id: string): void {
  button.dispatchEvent(new CustomEvent(CYCLE_SET, { detail: id }));
}

function cycleButton(it: RailCycle): HTMLButtonElement {
  const b = h('button', { type: 'button', class: 'rail-btn toggle-btn cycle-btn' }, [svg(it.icon)]);
  const set = (id: string): void => {
    const i = Math.max(0, it.modes.findIndex((m) => m.id === id));
    const next = it.modes[(i + 1) % it.modes.length];
    const label = `${it.modes[i].label} (clic: ${next.label.toLowerCase()})`;
    b.dataset.mode = it.modes[i].id;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(i < it.modes.length - 1));
  };
  set(it.value);
  b.addEventListener(CYCLE_SET, (e) => set((e as CustomEvent<string>).detail));
  b.addEventListener('click', () => {
    const i = Math.max(0, it.modes.findIndex((m) => m.id === b.dataset.mode));
    const next = it.modes[(i + 1) % it.modes.length].id;
    set(next);
    it.onChange(next);
  });
  return b;
}
