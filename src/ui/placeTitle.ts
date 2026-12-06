import { PLACES, type Place } from '../config/sources';
import { h, svg } from './dom';
import { ICON } from './icons';

/**
 * Titolo del luogo in alto a sinistra: l'elemento tipografico forte dell'interfaccia.
 * È anche il menu per saltare ai luoghi del prototipo.
 */
export class PlaceTitle {
  readonly root: HTMLElement;
  private readonly name: HTMLElement;
  private readonly meta: HTMLElement;
  private readonly list: HTMLElement;
  private readonly button: HTMLButtonElement;

  constructor(onPick: (p: Place) => void) {
    this.name = h('span', { class: 'place-name' });
    this.meta = h('span', { class: 'place-meta' });
    this.button = h('button', { class: 'place-button', type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'listbox' }, [
      this.name,
      svg(ICON.chevron),
    ]);
    this.list = h('ul', { class: 'place-list', role: 'listbox', hidden: true });
    for (const p of PLACES) {
      const item = h('li', {}, [
        h('button', { type: 'button', role: 'option', onclick: () => { this.close(); onPick(p); } }, [
          h('span', { class: 'pl-name' }, [p.name]),
          h('span', { class: 'pl-group' }, [p.summitM ? `${p.group}, ${p.summitM.toLocaleString('it-IT')} m` : p.group]),
        ]),
      ]);
      this.list.append(item);
    }
    this.button.addEventListener('click', () => (this.list.hidden ? this.open() : this.close()));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    document.addEventListener('click', (e) => !this.root.contains(e.target as Node) && this.close());
    this.root = h('header', { class: 'place' }, [this.button, this.meta, this.list]);
  }

  set(place: Place): void {
    this.name.textContent = place.name;
    this.meta.textContent = place.summitM
      ? `${place.group}, cima ${place.summitM.toLocaleString('it-IT')} m`
      : place.group;
  }

  private open(): void {
    this.list.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    (this.list.querySelector('button') as HTMLButtonElement | null)?.focus();
  }

  private close(): void {
    this.list.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
  }
}
