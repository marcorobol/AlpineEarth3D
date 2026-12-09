import { IMAGERY_SETS, S2_RECENT_ID, imageryById, ownSources, setAvailableIn, type Bounds, type ImagerySet, type ImagerySource, type SetGroup } from '../config/sources';
import { fmtDate, type S2Date } from '../lib/s2';
import { fmt, h, svg } from './dom';
import { ICON } from './icons';

export interface SheetState {
  imagerySet: string;
  stats: boolean;
  quality: boolean;
}

export interface SheetCallbacks {
  onImagerySet(id: string): void;
  onStats(on: boolean): void;
  /** Alta qualità: per accendere può chiedere conferma; false = annullato, l'interruttore torna spento. */
  onQuality(on: boolean): Promise<boolean>;
  /** Data scelta per Sentinel-2 del giorno. */
  onS2Date?(d: S2Date): void;
  /** Il pannello si è aperto (per aggiornare dati come lo spazio usato). */
  onOpen?(): void;
  /** La fonte ha immagini nel punto? (pixel delle tessere: controllo fine dopo il filtro sui riquadri) */
  covers?(s: ImagerySource, lng: number, lat: number): Promise<boolean>;
}

const GROUP_TITLE: Record<SetGroup, string | null> = { migliore: null, archivio: 'Archivio di questa zona', satellite: 'Tutto il mondo', rilievo: 'Rilievo' };

/** Pannello "Livelli": fotografie per stagione/anno, terreno, ombreggiatura, misure. */
export class LayersSheet {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly setList: HTMLElement;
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

    this.setList = h('div', { class: 'set-list', role: 'radiogroup', 'aria-label': 'Fotografie' });
    this.s2Row = h('div', { class: 's2-row', hidden: true });

    const switchRow = (label: string, checked: boolean, on: (v: boolean) => void | Promise<boolean>): HTMLElement => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked });
      input.addEventListener('change', async () => {
        const v = input.checked;
        if ((await on(v)) === false) input.checked = !v;
      });
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };

    this.panel = h('section', { id: 'layers-panel', class: 'sheet', hidden: true, 'aria-label': 'Livelli' }, [
      h('div', { class: 'sheet-head' }, [
        h('h2', {}, ['Fotografie']),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => this.setOpen(false) }, [svg(ICON.close)]),
      ]),
      this.setList,
      this.s2Row,
      // Prestazioni: qualità della mesh e delle tessere (più dati) e misure di frame e tessere.
      switchRow('Migliora la qualità (scarica più dati)', state.quality, (v) => this.cb.onQuality(v)),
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
    this.renderSets();
  }

  /** Sezione aggiuntiva (es. uso offline), prima dei collegamenti in fondo. */
  addSection(el: HTMLElement): void {
    this.panel.insertBefore(el, this.links);
  }

  setOpen(open: boolean): void {
    if (open && this.panel.hidden) this.cb.onOpen?.();
    if (open) void Promise.resolve().then(() => this.refine());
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
    this.renderSets();
  }

  /**
   * Vista della mappa: l'elenco mostra solo i set con immagini proprie qui (più quello scelto).
   * Si ridisegna solo se l'elenco cambia.
   */
  setView(view: Bounds, center: [number, number]): void {
    this.view = view;
    this.center = center;
    this.absent = new Set();
    this.refineToken++;
    this.renderSets();
    if (this.panel.hidden === false) void this.refine();
  }

  private view: Bounds | null = null;
  private center: [number, number] | null = null;
  /** Set esclusi dal controllo fine per la vista corrente. */
  private absent = new Set<string>();
  private refineToken = 0;
  private refined = -1;

  /** Controllo fine (solo a pannello aperto: scarica una tessera per fonte candidata). */
  private async refine(): Promise<void> {
    const token = this.refineToken;
    if (!this.cb.covers || !this.center || this.refined === token) return;
    this.refined = token;
    const [lng, lat] = this.center;
    // Solo l'archivio: i set satellitari valgono su aree larghe (Satellite del giorno ha il suo avviso fuori zona).
    const candidates = IMAGERY_SETS.filter((s) => s.group === 'archivio' && this.here(s));
    const results = await Promise.all(
      candidates.map(async (s) => [s.id, (await Promise.all(ownSources(s).map((o) => this.cb.covers!(o, lng, lat).catch(() => true)))).some(Boolean)] as const),
    );
    if (token !== this.refineToken) return;
    this.absent = new Set(results.filter(([, ok]) => !ok).map(([id]) => id));
    this.renderSets();
  }

  private here(s: ImagerySet): boolean {
    return !this.view || (setAvailableIn(s, this.view) && !this.absent.has(s.id));
  }

  /**
   * Set da elencare: disponibili qui, più quello attivo anche se qui non ha immagini. "Solo rilievo" no: si sceglie
   * con il pulsante terreno/foto della colonna a destra.
   */
  private listed(): ImagerySet[] {
    return IMAGERY_SETS.filter((s) => s.group !== 'rilievo' && (s.id === this.state.imagerySet || this.here(s)));
  }

  private renderSets(): void {
    const sets = this.listed();
    const here = (s: ImagerySet) => this.here(s);
    this.setList.replaceChildren(
      ...sets.flatMap((set, i) => {
        const src = imageryById(set.primary);
        const selected = set.id === this.state.imagerySet;
        const title = GROUP_TITLE[set.group];
        const head = title && sets[i - 1]?.group !== set.group ? [h('h3', { class: 'set-group' }, [title])] : [];
        const meta = set.summary
          ? [h('span', { class: 'set-date' }, [set.summary])]
          : [
              h('span', { class: 'set-res' }, [fmt.res(src.resolutionM)]),
              h('span', { class: 'set-date' }, [here(set) ? (src.date ?? 'Data non indicata') : 'Nessuna immagine in questa zona']),
            ];
        return [...head, h(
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
          [h('span', { class: 'set-name' }, [set.label]), ...meta],
        )];
      }),
    );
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
              ? 'Sentinel-2 di un giorno non disponibile in questa zona.'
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
