import { IMAGERY_SETS, SEASONS, imageryById, type ImagerySet, type Season } from '../config/sources';
import type { TerrainMode } from '../map/style';
import { fmt, h, svg } from './dom';
import { ICON } from './icons';

export interface SheetState {
  imagerySet: string;
  terrain: TerrainMode;
  hillshade: boolean;
  labels: boolean;
  stats: boolean;
}

export interface SheetCallbacks {
  onImagerySet(id: string): void;
  onTerrain(mode: TerrainMode): void;
  onHillshade(on: boolean): void;
  onLabels(on: boolean): void;
  onStats(on: boolean): void;
}

const seasonOf = (s: ImagerySet): Season => imageryById(s.primary).season;

/** Pannello "Livelli": fotografie per stagione/anno, terreno, ombreggiatura, misure. */
export class LayersSheet {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly setList: HTMLElement;
  private readonly chips: HTMLElement;
  private season: Season | 'tutte' = 'tutte';

  constructor(
    private state: SheetState,
    private readonly cb: SheetCallbacks,
  ) {
    this.toggle = h('button', { type: 'button', class: 'layers-btn', 'aria-expanded': 'false', 'aria-controls': 'layers-panel' }, [
      svg(ICON.layers),
      h('span', {}, ['Livelli']),
    ]);
    this.toggle.addEventListener('click', () => this.setOpen(this.panel.hidden !== false));

    this.chips = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Stagione' });
    this.setList = h('div', { class: 'set-list', role: 'radiogroup', 'aria-label': 'Fotografie' });

    const terrainOpt = (mode: TerrainMode, title: string, desc: string): HTMLElement =>
      h('label', { class: 'opt' }, [
        h('input', { type: 'radio', name: 'terrain', value: mode, checked: state.terrain === mode, onchange: () => this.cb.onTerrain(mode) }),
        h('span', { class: 'opt-body' }, [h('span', { class: 'opt-title' }, [title]), h('span', { class: 'opt-desc' }, [desc])]),
      ]);
    const switchRow = (label: string, checked: boolean, on: (v: boolean) => void): HTMLElement => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked });
      input.addEventListener('change', () => on(input.checked));
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };

    this.panel = h('section', { id: 'layers-panel', class: 'sheet', hidden: true, 'aria-label': 'Livelli' }, [
      h('div', { class: 'sheet-head' }, [
        h('h2', {}, ['Fotografie']),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => this.setOpen(false) }, [svg(ICON.close)]),
      ]),
      this.chips,
      this.setList,
      h('h2', {}, ['Terreno']),
      h('div', { class: 'opts' }, [
        terrainOpt('hd', 'Alta definizione', 'DTM provinciali: 0,5 m nei fondovalle altoatesini e al Sass Pordoi (LiDAR Trentino, area di prova), 2,5 m sul resto dell’Alto Adige, Mapterhorn altrove.'),
        terrainOpt('dsm', 'Con edifici e alberi', 'DSM Alto Adige (0,5 m dove c’è, altrimenti 2,5 m) e Trentino 0,5 m a Canazei (area di prova): tetti e chiome in rilievo. Altrove come Alta definizione. Quote e pendenze includono il bosco.'),
        terrainOpt('mapterhorn', 'Mapterhorn', 'Mosaico pubblico: 2,5 m in Alto Adige, 5 m in Trentino, tessere fino a z15.'),
      ]),
      switchRow('Nomi di cime, paesi e strade', state.labels, (v) => this.cb.onLabels(v)),
      switchRow('Ombreggiatura del rilievo', state.hillshade, (v) => this.cb.onHillshade(v)),
      switchRow('Misure di prestazione', state.stats, (v) => this.cb.onStats(v)),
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
    ]);

    this.root = h('div', { class: 'layers' }, [this.panel, this.toggle]);
    this.renderChips();
    this.renderSets();
  }

  setOpen(open: boolean): void {
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  setImagerySet(id: string): void {
    this.state = { ...this.state, imagerySet: id };
    this.renderSets();
  }

  private renderChips(): void {
    const available = new Set(IMAGERY_SETS.map(seasonOf));
    const chip = (id: Season | 'tutte', label: string, hint: string, disabled: boolean): HTMLButtonElement =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          role: 'radio',
          'aria-checked': String(this.season === id),
          disabled,
          title: hint,
          onclick: () => {
            this.season = id;
            this.renderChips();
            this.renderSets();
          },
        },
        [label],
      );
    this.chips.replaceChildren(
      chip('tutte', 'Tutte', 'Tutte le fotografie disponibili', false),
      ...SEASONS.map((s) => chip(s.id, s.label, s.hint, !available.has(s.id))),
    );
  }

  private renderSets(): void {
    const sets = IMAGERY_SETS.filter((s) => this.season === 'tutte' || seasonOf(s) === this.season);
    this.setList.replaceChildren(
      ...sets.map((set) => {
        const src = imageryById(set.primary);
        const selected = set.id === this.state.imagerySet;
        return h(
          'button',
          {
            type: 'button',
            class: 'set',
            role: 'radio',
            'aria-checked': String(selected),
            onclick: () => {
              this.cb.onImagerySet(set.id);
              this.setImagerySet(set.id);
            },
          },
          [
            h('span', { class: 'set-name' }, [set.label]),
            h('span', { class: 'set-res' }, [fmt.res(src.resolutionM)]),
            h('span', { class: 'set-date' }, [src.date ?? 'Data non indicata']),
          ],
        );
      }),
    );
    if (!sets.length) this.setList.append(h('p', { class: 'empty' }, ['Nessuna fotografia reale per questa stagione.']));
  }
}
