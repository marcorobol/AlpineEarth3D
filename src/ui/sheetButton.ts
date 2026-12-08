import { h, svg } from './dom';
import { ICON } from './icons';
import { joinPanelGroup } from './panelGroup';

/**
 * Pulsante in basso che apre un pannello proprio (stesso aspetto di "Livelli"): titolo, chiusura, contenuto.
 * Uno solo dei pannelli resta aperto.
 */
export class SheetButton {
  readonly root: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly closeOthers: () => void;

  constructor(o: { id: string; title: string; label: string; icon: string; content: HTMLElement; onOpen?: () => void }) {
    this.label = h('span', {}, [o.label]);
    this.toggle = h('button', { type: 'button', class: 'layers-btn', title: o.title, 'aria-expanded': 'false', 'aria-controls': o.id }, [svg(o.icon), this.label]);
    this.panel = h('section', { id: o.id, class: 'sheet', hidden: true, 'aria-label': o.title }, [
      h('div', { class: 'sheet-head' }, [
        h('h2', {}, [o.title]),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => this.setOpen(false) }, [svg(ICON.close)]),
      ]),
      o.content,
    ]);
    this.closeOthers = joinPanelGroup(this);
    this.toggle.addEventListener('click', () => {
      const open = this.panel.hidden !== false;
      if (open) o.onOpen?.();
      this.setOpen(open);
    });
    this.root = h('div', { class: 'layers' }, [this.panel, this.toggle]);
  }

  setOpen(open: boolean): void {
    if (open) this.closeOthers();
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  setLabel(label: string, icon?: string): void {
    this.label.textContent = label;
    if (icon) this.toggle.firstElementChild?.replaceWith(svg(icon));
  }
}
