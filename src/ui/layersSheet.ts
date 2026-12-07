import { IMAGERY_SETS, S2_RECENT_ID, SEASONS, imageryById, type ImagerySet, type Season } from '../config/sources';
import { fmtDate, type S2Date } from '../lib/s2';
import type { TerrainMode } from '../map/style';
import { fmt, h, svg } from './dom';
import { ICON } from './icons';

export interface SheetState {
  imagerySet: string;
  terrain: TerrainMode;
  hillshade: boolean;
  labels: boolean;
  contours: boolean;
  stats: boolean;
}

export interface SheetCallbacks {
  onImagerySet(id: string): void;
  onTerrain(mode: TerrainMode): void;
  onHillshade(on: boolean): void;
  onLabels(on: boolean): void;
  onContours(on: boolean): void;
  onStats(on: boolean): void;
  /** Data scelta per Sentinel-2 del giorno. */
  onS2Date?(d: S2Date): void;
  /** Il pannello si è aperto (per aggiornare dati come lo spazio usato). */
  onOpen?(): void;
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
  private readonly s2Row: HTMLElement;
  private s2Dates: S2Date[] | 'loading' | 'error' | 'outside' = 'loading';
  private s2Selected?: string;
  private readonly links: HTMLElement;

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
    this.s2Row = h('div', { class: 's2-row', hidden: true });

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
      this.s2Row,
      h('h2', {}, ['Terreno']),
      h('div', { class: 'opts' }, [
        terrainOpt('hd', 'Alta definizione', 'Terreno nudo. In Alto Adige il DTM provinciale: 0,5 m nei fondovalle, 2,5 m altrove. In Trentino il LiDAR 0,5 m a Sella-Pordoi-Canazei e Marmolada (0,8 m a Catinaccio e Pale di San Martino), altrove Mapterhorn 5 m. Sulle Lyngen Alps (Norvegia) il DTM Kartverket 0,5 m. Altrove è Mapterhorn: la fonte al centro è scritta in basso.'),
        terrainOpt('dsm', 'Con edifici e alberi', 'Tetti e chiome in rilievo: DSM Alto Adige (0,5 m dove c’è, altrimenti 2,5 m) e LiDAR Trentino 0,5–0,8 m a Sella-Pordoi-Canazei, Marmolada, Catinaccio e Pale di San Martino. Altrove come Alta definizione. Quote e pendenze includono il bosco.'),
        terrainOpt('mapterhorn', 'Mapterhorn', 'Mosaico di dati nazionali e regionali: Trentino 5 m, Alto Adige 2,5 m, Svizzera 0,5 m, Austria 1 m, Veneto e Friuli 10 m. Tessere fino a z15 (circa 1,6 m).'),
      ]),
      switchRow('Nomi di cime, paesi e strade', state.labels, (v) => this.cb.onLabels(v)),
      switchRow('Curve di livello', state.contours, (v) => this.cb.onContours(v)),
      switchRow('Ombreggiatura del rilievo', state.hillshade, (v) => this.cb.onHillshade(v)),
      switchRow('Misure di prestazione', state.stats, (v) => this.cb.onStats(v)),
      (this.links = h('div', { class: 'sheet-links' })),
    ]);
    this.links.append(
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
      h('a', { class: 'sheet-link', href: 'privacy.html' }, ['Informativa sulla privacy']),
    );

    this.root = h('div', { class: 'layers' }, [this.panel, this.toggle]);
    this.renderChips();
    this.renderSets();
  }

  /** Sezione aggiuntiva (es. uso offline), prima dei collegamenti in fondo. */
  addSection(el: HTMLElement): void {
    this.panel.insertBefore(el, this.links);
  }

  setOpen(open: boolean): void {
    if (open && this.panel.hidden) this.cb.onOpen?.();
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  setImagerySet(id: string): void {
    this.state = { ...this.state, imagerySet: id };
    this.renderSets();
  }

  /** Date disponibili per Sentinel-2 del giorno (dal catalogo STAC) e data attiva. */
  setS2Dates(dates: S2Date[] | 'loading' | 'error' | 'outside', selected?: string): void {
    this.s2Dates = dates;
    this.s2Selected = selected;
    this.renderChips();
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
    this.renderS2Row();
  }

  private renderS2Row(): void {
    const show = this.state.imagerySet === S2_RECENT_ID;
    this.s2Row.hidden = !show;
    if (!show) return;
    const d = this.s2Dates;
    if (d === 'loading' || d === 'error' || d === 'outside' || !d.length) {
      const msg =
        d === 'loading'
          ? 'Cerco i passaggi del satellite…'
          : d === 'error'
            ? 'Catalogo Copernicus non raggiungibile.'
            : d === 'outside'
              ? 'Satellite del giorno disponibile solo nelle Alpi.'
              : 'Nessun passaggio negli ultimi 90 giorni.';
      this.s2Row.replaceChildren(h('p', { class: 'empty' }, [msg]));
      return;
    }
    const select = h(
      'select',
      { id: 's2-date', onchange: (e: Event) => {
        const v = (e.target as HTMLSelectElement).value;
        const found = d.find((x) => x.date === v);
        if (found) this.cb.onS2Date?.(found);
      } },
      d.map((x) => h('option', { value: x.date, selected: x.date === this.s2Selected }, [`${fmtDate(x.date)} · nubi ${Math.round(x.cloud)}%`])),
    );
    this.s2Row.replaceChildren(
      h('label', { for: 's2-date' }, ['Data del passaggio']),
      select,
      h('p', { class: 'opt-desc' }, ['10 m per pixel. Le nubi indicate sono quelle della scena intera (110 km), non della vista.']),
    );
  }
}
