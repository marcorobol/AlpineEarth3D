/**
 * Pannello della vista inverno, come quello del meteo: ridotto mostra le legende di ciò che la distingue (neve nuova
 * prevista e neve vista dal satellite), alzato anche gli altri strati invernali, la data della foto e i limiti.
 */
import type * as maplibregl from 'maplibre-gl';
import type { S2Date } from '../lib/s2';
import { h, svg } from './dom';
import { ICON } from './icons';

/** Gli strati che il pannello accende e spegne (le schede di Livelli). */
export type WinterCard = 'snow' | 'wet-snow' | 'ski' | 'avalanche' | 'stations';

export interface WinterPanelOptions {
  map: maplibregl.Map;
  /** Sezione della neve prevista (freshSnow.ts). */
  fresh: HTMLElement;
  freshStatus: HTMLElement;
  /** Sezione della neve al suolo stimata (snowDepth.ts). */
  depth: HTMLElement;
  /** Legende che stanno in basso e, con il pannello aperto, al suo interno. */
  snowLegend: HTMLElement;
  avalancheLegend: HTMLElement;
  isOn(card: WinterCard): boolean;
  toggle(card: WinterCard): void;
  onDate(date: S2Date): void;
  onClose(): void;
}

const day = (d: string): string => new Date(`${d}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

export class WinterPanel {
  readonly root: HTMLElement;
  private readonly grip: HTMLButtonElement;
  private readonly boxes = new Map<WinterCard, HTMLInputElement>();
  private readonly more: HTMLElement;
  private readonly dates: HTMLSelectElement;
  private readonly cross: HTMLElement;
  private readonly slots: [HTMLElement, HTMLElement][] = [];
  private readonly homes = new Map<HTMLElement, HTMLElement>();
  private list: S2Date[] = [];
  private expanded = false;
  private open_ = false;
  private padding = 0;

  constructor(private readonly o: WinterPanelOptions) {
    this.grip = h('button', { type: 'button', class: 'meteo-grip', 'aria-label': 'Alza o abbassa il pannello', 'aria-expanded': 'false' });
    const head = h('div', { class: 'meteo-top' }, [
      this.grip,
      h('div', { class: 'meteo-head' }, [h('strong', { class: 'meteo-when' }, ['Inverno']), o.freshStatus, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi la vista inverno', onclick: () => o.onClose() }, [svg(ICON.close)])]),
    ]);
    const toggle = (card: WinterCard, label: string): HTMLElement => {
      const input = h('input', { type: 'checkbox' });
      input.addEventListener('change', () => {
        o.toggle(card);
        this.sync();
      });
      this.boxes.set(card, input);
      return h('label', { class: 'winter-toggle' }, [input, h('strong', {}, [label])]);
    };
    const section = (children: HTMLElement[]): HTMLElement => h('div', { class: 'winter-section' }, children);
    const slot = (legend: HTMLElement): HTMLElement => {
      const el = h('div', { class: 'winter-slot' });
      this.slots.push([legend, el]);
      return el;
    };
    this.dates = h('select', { class: 'meteo-model', 'aria-label': 'Giorno della foto dal satellite' }, []);
    this.dates.addEventListener('change', () => {
      const d = this.list.find((x) => x.date === this.dates.value);
      if (d) o.onDate(d);
    });
    this.more = h('div', { class: 'winter-more', hidden: true }, [
      h('div', { class: 'winter-section winter-grid' }, [toggle('wet-snow', 'Neve bagnata'), toggle('ski', 'Scialpinismo'), toggle('avalanche', 'Valanghe'), toggle('stations', 'Stazioni meteo')]),
      slot(o.avalancheLegend),
      section([h('label', { class: 'winter-toggle' }, [h('strong', {}, ['Foto dal satellite']), this.dates])]),
      h('p', { class: 'winter-note' }, ['Stime. Al suolo, dove il satellite vede neve: media tra stazioni vicine (secondo la quota) e modello ICON 2I corretto con le stazioni; errore medio circa 20 cm, poche stazioni sotto i 1200 m. Nuova: ICON 2I, 1 mm ≈ 1 cm. Senza il vento.']),
    ]);
    this.root = h('section', { class: 'meteo-panel winter-panel', 'aria-label': 'Inverno', hidden: true }, [head, o.depth, o.fresh, h('div', { class: 'winter-section winter-row' }, [toggle('snow', 'Satellite'), slot(o.snowLegend)]), this.more]);
    this.drag(head);
    this.cross = h('div', { class: 'meteo-cross winter-cross', 'aria-hidden': 'true', hidden: true });
    o.map.getContainer().append(this.cross);
    new ResizeObserver(() => {
      if (!this.open_) return;
      document.body.style.setProperty('--meteo-h', `${this.root.offsetHeight}px`);
      this.fitCenter();
    }).observe(this.root);
  }

  setOpen(open: boolean): void {
    if (open === this.open_) return;
    this.open_ = open;
    this.root.hidden = !open;
    this.cross.hidden = !open;
    document.body.classList.toggle('winter-mode', open);
    for (const [legend, slot] of this.slots) {
      if (open) {
        this.homes.set(legend, legend.parentElement!);
        slot.append(legend);
      } else this.homes.get(legend)?.append(legend);
    }
    if (open) this.expand(false);
    this.sync();
    this.fitCenter();
  }

  /** Le spunte seguono le schede di Livelli. */
  sync(): void {
    for (const [card, input] of this.boxes) input.checked = this.o.isOn(card);
  }

  /** I giorni con una foto del satellite e quello mostrato. */
  setDates(dates: S2Date[], selected?: string): void {
    this.list = dates;
    this.dates.replaceChildren(...dates.map((d) => h('option', { value: d.date }, [`${day(d.date)} · nubi ${Math.round(d.cloud)}%`])));
    if (selected) this.dates.value = selected;
  }

  private expand(on: boolean): void {
    this.expanded = on;
    this.more.hidden = !on;
    this.root.classList.toggle('expanded', on);
    this.grip.setAttribute('aria-expanded', String(on));
  }

  private drag(head: HTMLElement): void {
    let start: number | null = null;
    let dragged = false;
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.icon-btn')) return;
      start = e.clientY;
      dragged = false;
    });
    head.addEventListener('pointermove', (e) => {
      if (start === null) return;
      const dy = e.clientY - start;
      if (Math.abs(dy) < 8 && !dragged) return;
      if (!dragged) head.setPointerCapture(e.pointerId);
      dragged = true;
      this.root.style.transform = `translateY(${Math.max(0, dy)}px)`;
    });
    const end = (e: PointerEvent): void => {
      if (start === null) return;
      const dy = e.type === 'pointercancel' ? 0 : e.clientY - start;
      start = null;
      this.root.style.transform = '';
      if (!dragged) return;
      if (dy < -30) this.expand(true);
      else if (dy > 60 && !this.expanded) this.o.onClose();
      else if (dy > 30) this.expand(false);
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    this.grip.addEventListener('click', () => {
      if (!dragged) this.expand(!this.expanded);
      dragged = false;
    });
  }

  /** Sul telefono il centro della mappa sta in mezzo alla parte libera sopra il pannello. */
  private fitCenter(): void {
    const box = this.o.map.getContainer();
    const sheet = this.root.offsetWidth >= box.clientWidth * 0.9;
    const want = this.open_ && sheet ? Math.min(this.root.offsetHeight, box.clientHeight - 120) : 0;
    if (Math.abs(want - this.padding) < 3) return;
    this.padding = want;
    this.cross.style.marginTop = `${-13 - want / 2}px`;
    this.o.map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: want }, duration: 250 });
  }
}
