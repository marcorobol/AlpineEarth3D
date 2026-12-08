import { SPORTS, type Sport } from '../map/osmTrails';
import { h } from './dom';

/** Sezione "Attività" del pannello Livelli: escursionismo o mountain bike (stesso aspetto della lista foto). */
export class SportPicker {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;

  constructor(
    private current: Sport,
    private readonly onChange: (s: Sport) => void,
  ) {
    this.list = h('div', { class: 'set-list', role: 'radiogroup', 'aria-label': 'Attività' });
    this.root = h('div', { class: 'sport' }, [h('h2', {}, ['Attività']), this.list]);
    this.render();
  }

  private render(): void {
    this.list.replaceChildren(
      ...SPORTS.map((s) =>
        h(
          'button',
          {
            type: 'button',
            class: 'set',
            role: 'radio',
            'aria-checked': String(s.id === this.current),
            onclick: () => {
              if (s.id === this.current) return;
              this.current = s.id;
              this.render();
              this.onChange(s.id);
            },
          },
          [h('span', { class: 'set-name' }, [s.label]), h('span', { class: 'set-date' }, [s.summary])],
        ),
      ),
    );
  }
}
