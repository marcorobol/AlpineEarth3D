import { inviteLinks } from './invite';
import { Capacitor } from '@capacitor/core';
import { dragToClose } from './dragToClose';
import { h, svg } from './dom';
import { ICON } from './icons';
import { showReleaseNotes } from './whatsNew';

export interface MenuState {
  stats: boolean;
  quality: boolean;
}

export interface MenuCallbacks {
  onStats(on: boolean): void;
  /** Alta qualità: per accendere può chiedere conferma; false = annullato, l'interruttore torna spento. */
  onQuality(on: boolean): Promise<boolean>;
  /** Il menu si è aperto (per aggiornare dati come lo spazio usato, o chiudere Livelli). */
  onOpen?(): void;
}

/**
 * Menu in alto a sinistra, prima della ricerca (2026-12-12): tutto ciò che non è una scelta della mappa. Attività personali, uso offline,
 * "Avanzate" (qualità e misure di prestazione), strumenti di sviluppo e collegamenti. Stesso foglio del menu Livelli:
 * riquadro sotto il pulsante su schermi larghi, foglio in basso a tutta larghezza sul telefono.
 */
export class MenuSheet {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  /** Parte che scorre, sotto la testata: la barra di scorrimento resta dentro gli angoli arrotondati. */
  private readonly body: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly links: HTMLElement;
  private readonly advanced: HTMLElement;
  private readonly statsRow: HTMLElement;

  constructor(
    state: MenuState,
    private readonly cb: MenuCallbacks,
  ) {
    this.toggle = h('button', { type: 'button', class: 'layers-btn menu-btn', 'aria-expanded': 'false', 'aria-controls': 'menu-panel', 'aria-label': 'Menu: attività, uso offline, avanzate', title: 'Menu' }, [
      svg(ICON.menu),
    ]);
    this.toggle.addEventListener('click', () => this.setOpen(this.panel.hidden !== false));

    const switchRow = (label: string, checked: boolean, on: (v: boolean) => void | Promise<boolean>): HTMLElement => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked });
      input.addEventListener('change', async () => {
        const v = input.checked;
        if ((await on(v)) === false) input.checked = !v;
      });
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };

    const head = h('div', { class: 'sheet-head' }, [
      h('h2', {}, ['Menu']),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => this.setOpen(false) }, [svg(ICON.close)]),
    ]);
    this.body = h('div', { class: 'sheet-body' }, [
      // Le sezioni aggiunte (attività, offline) vanno prima di "Avanzate".
      (this.advanced = h('div', { class: 'advanced' }, [
        h('h2', {}, ['Avanzate']),
        switchRow('Migliora la qualità (scarica più dati)', state.quality, (v) => this.cb.onQuality(v)),
        (this.statsRow = switchRow('Misure di prestazione', state.stats, (v) => this.cb.onStats(v))),
      ])),
      (this.links = h('div', { class: 'sheet-links' })),
    ]);
    this.panel = h('section', { id: 'menu-panel', class: 'sheet menu-sheet', hidden: true, 'aria-label': 'Menu' }, [head, this.body]);
    this.links.append(
      // Nell'app Android il prototipo CesiumJS non c'è (peserebbe quanto il resto).
      ...(Capacitor.isNativePlatform() ? [] : [
      h(
        'a',
        {
          class: 'sheet-link',
          href: 'cesium.html',
          // stessa vista: l'hash di MapLibre è letto anche dal prototipo
          onclick: (e: MouseEvent) => ((e.currentTarget as HTMLAnchorElement).href = `cesium.html${location.hash}`),
        },
        ['Apri questa vista nel prototipo CesiumJS'],
      ),
      ]),
      ...inviteLinks(),
      h('button', { type: 'button', class: 'sheet-link sheet-link-btn', onclick: () => showReleaseNotes(__APP_VERSION__, __APP_REPO__) }, ['Novità']),
      h('a', { class: 'sheet-link', href: 'privacy.html' }, ['Informativa sulla privacy']),
      // L'app pubblicata include librerie GPL-2.0: licenze e codice sorgente a un tocco.
      ...(__APP_REPO__ ? [h('a', { class: 'sheet-link', href: `${__APP_REPO__}/blob/main/NOTICE.md`, target: '_blank', rel: 'noopener' }, ['Licenze e codice sorgente'])] : []),
      // Generato dalla build (scripts/vite/licenses.ts).
      h('a', { class: 'sheet-link', href: 'licenses.txt', target: '_blank', rel: 'noopener' }, ['Licenze delle librerie']),
      h('p', { class: 'sheet-version' }, [
        `Versione ${__APP_VERSION__ || '—'} · commit `,
        // Il «+» (modifiche non salvate) non fa parte dell'identificativo del commit.
        __APP_REPO__ && /^[0-9a-f]{7,40}\+?$/.test(__APP_COMMIT__)
          ? h('a', { href: `${__APP_REPO__}/commit/${__APP_COMMIT__.replace('+', '')}`, target: '_blank', rel: 'noopener' }, [__APP_COMMIT__])
          : __APP_COMMIT__,
      ]),
    );
    this.root = h('div', { class: 'layers menu' }, [this.panel, this.toggle]);
    this.panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      this.setOpen(false);
      this.toggle.focus();
    });
    dragToClose(head, this.panel, () => this.setOpen(false));
  }

  /** L'interruttore delle misure segue il pannello chiuso con la sua «×». */
  setStats(on: boolean): void {
    this.statsRow.querySelector('input')!.checked = on;
  }

  get isOpen(): boolean {
    return this.panel.hidden === false;
  }

  /**
   * Sezione aggiuntiva: di norma (attività, uso offline) prima di "Avanzate"; con `afterAdvanced` dopo, prima dei
   * collegamenti in fondo (strumenti di sviluppo).
   */
  addSection(el: HTMLElement, afterAdvanced = false): void {
    this.body.insertBefore(el, afterAdvanced ? this.links : this.advanced);
  }

  setOpen(open: boolean): void {
    if (open && this.panel.hidden) this.cb.onOpen?.();
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }
}
