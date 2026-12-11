import { IMAGERY_SETS, S2_RECENT_ID, S2_SEASONS_ID, imageryById, ownSources, setAvailableIn, type Bounds, type ImagerySet, type ImagerySource, type SetGroup } from '../config/sources';
import { fmtDate, fmtMonth, type MonthBest, type S2Date } from '../lib/s2';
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
  /** Mese scelto in "Stagioni" (il suo giorno migliore). */
  onSeasonDate?(d: S2Date): void;
  /** Il pannello si è aperto (per aggiornare dati come lo spazio usato). */
  onOpen?(): void;
  /** La fonte ha immagini nel punto? (pixel delle tessere: controllo fine dopo il filtro sui riquadri) */
  covers?(s: ImagerySource, lng: number, lat: number): Promise<boolean>;
  /** Anteprime dei set nel centro della vista (src/map/setPreview.ts); senza, l'elenco è solo testo. */
  preview?: {
    key(set: ImagerySet, lng: number, lat: number): string;
    draw(canvas: HTMLCanvasElement, set: ImagerySet, lng: number, lat: number): Promise<boolean>;
  };
}

interface Thumb {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  key?: string;
}

/** In cima, senza intestazione: "Migliore per zona" e "Satellite live". */
const GROUP_TITLE: Record<SetGroup, string | null> = { migliore: null, archivio: 'Archivio di questa zona', satellite: 'Tutto il mondo', rilievo: 'Rilievo' };

/** Pannello "Livelli": fotografie per stagione/anno, terreno, ombreggiatura, misure. */
export class LayersSheet {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly setList: HTMLElement;
  private readonly s2Row: HTMLElement;
  private readonly seasonsRow: HTMLElement;
  private seasons: MonthBest[] | 'loading' | 'error' | 'outside' = 'loading';
  private seasonSelected?: string;
  private s2Dates: S2Date[] | 'loading' | 'error' | 'outside' = 'loading';
  private s2Selected?: string;
  private readonly links: HTMLElement;
  private readonly advanced: HTMLElement;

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
    this.seasonsRow = h('div', { class: 's2-row seasons-row', hidden: true });

    const switchRow = (label: string, checked: boolean, on: (v: boolean) => void | Promise<boolean>): HTMLElement => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked });
      input.addEventListener('change', async () => {
        const v = input.checked;
        if ((await on(v)) === false) input.checked = !v;
      });
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };

    const head = h('div', { class: 'sheet-head' }, [
      h('h2', {}, ['Fotografie']),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => this.setOpen(false) }, [svg(ICON.close)]),
    ]);
    this.panel = h('section', { id: 'layers-panel', class: 'sheet', hidden: true, 'aria-label': 'Livelli' }, [
      head,
      // La scelta della data di Satellite live sta nell'elenco, subito sotto il suo set (renderSets).
      this.setList,
      // Avanzate, dopo le sezioni aggiunte (attività, offline): qualità della mesh e delle tessere (più dati) e
      // misure di frame e tessere.
      (this.advanced = h('div', { class: 'advanced' }, [
        h('h2', {}, ['Avanzate']),
        switchRow('Migliora la qualità (scarica più dati)', state.quality, (v) => this.cb.onQuality(v)),
        switchRow('Misure di prestazione', state.stats, (v) => this.cb.onStats(v)),
      ])),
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
    // Esc chiude il menu (e riporta il fuoco sul pulsante).
    this.panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      this.setOpen(false);
      this.toggle.focus();
    });
    this.dragToClose(head);
    this.renderSets();
  }

  /** Schermi piccoli: il menu è un foglio in basso che si chiude trascinando la testata verso il basso. */
  private dragToClose(handle: HTMLElement): void {
    let start: { y: number; id: number } | null = null;
    const small = () => matchMedia('(max-width: 760px)').matches;
    handle.addEventListener('pointerdown', (e) => {
      if (!small() || (e.target as HTMLElement).closest('button')) return;
      start = { y: e.clientY, id: e.pointerId };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (start?.id !== e.pointerId) return;
      this.panel.style.transform = `translateY(${Math.max(0, e.clientY - start.y)}px)`;
    });
    const end = (e: PointerEvent) => {
      if (start?.id !== e.pointerId) return;
      const dy = e.clientY - start.y;
      start = null;
      this.panel.style.transform = '';
      if (dy > 80) this.setOpen(false);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  /**
   * Sezione aggiuntiva: di norma (es. uso offline) prima di "Avanzate"; con `afterAdvanced` dopo, prima dei
   * collegamenti in fondo (strumenti di sviluppo).
   */
  addSection(el: HTMLElement, afterAdvanced = false): void {
    this.panel.insertBefore(el, afterAdvanced ? this.links : this.advanced);
  }

  setOpen(open: boolean): void {
    if (open && this.panel.hidden) this.cb.onOpen?.();
    if (open) void Promise.resolve().then(() => this.refine());
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) this.drawThumbs();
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

  /** Giorno migliore di ogni mese per "Stagioni" e data attiva. */
  setSeasons(months: MonthBest[] | 'loading' | 'error' | 'outside', selected?: string): void {
    this.seasons = months;
    this.seasonSelected = selected;
    this.renderSeasonsRow();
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

  /** Riquadri delle anteprime, uno per set: restano tra un disegno dell'elenco e l'altro (niente sfarfallio). */
  private readonly thumbs = new Map<string, Thumb>();

  private thumb(set: ImagerySet): HTMLElement | null {
    if (!this.cb.preview) return null;
    let t = this.thumbs.get(set.id);
    if (!t) {
      // 256 px: la tessera a scala 1:1, nitida anche nelle schede larghe degli schermi piccoli.
      const canvas = h('canvas', { width: 256, height: 256 });
      // Icona sopra l'anteprima dei due set in cima: valgono ovunque, non sono una foto della zona.
      const badge =
        set.id === 'recenti'
          ? h('span', { class: 'set-badge best' }, [svg(ICON.best)])
          : set.id === S2_RECENT_ID
            ? h('span', { class: 'set-badge live' }, [svg(ICON.live)])
            : set.id === S2_SEASONS_ID
              ? h('span', { class: 'set-badge seasons' }, [svg(ICON.seasons)])
              : null;
      t = { canvas, el: h('span', { class: 'set-thumb', 'aria-hidden': 'true' }, [canvas, badge]) };
      this.thumbs.set(set.id, t);
    }
    return t.el;
  }

  /** Aggiorna le anteprime visibili (solo a menu aperto: scaricano una tessera per fonte). */
  private drawThumbs(): void {
    const p = this.cb.preview;
    if (!p || !this.center || this.panel.hidden) return;
    const [lng, lat] = this.center;
    for (const set of this.listed()) {
      const t = this.thumbs.get(set.id);
      if (!t) continue;
      const key = p.key(set, lng, lat);
      if (t.key === key) continue;
      t.key = key;
      t.el.classList.add('loading');
      void p
        .draw(t.canvas, set, lng, lat)
        .catch(() => false)
        .then((ok) => {
          if (t.key !== key) return; // la vista è cambiata nel frattempo: ci pensa il disegno successivo
          t.el.classList.remove('loading');
          t.el.classList.toggle('none', !ok);
        });
    }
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
        const head = title && (i === 0 || GROUP_TITLE[sets[i - 1].group] !== title) ? [h('h3', { class: 'set-group' }, [title])] : [];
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
          [this.thumb(set), h('span', { class: 'set-name' }, [set.label]), ...meta],
        ), ...(set.id === S2_RECENT_ID ? [this.s2Row] : set.id === S2_SEASONS_ID ? [this.seasonsRow] : [])];
      }),
    );
    this.setList.classList.toggle('with-thumbs', !!this.cb.preview);
    this.drawThumbs();
    this.renderS2Row();
    this.renderSeasonsRow();
  }

  /** Dodici mesi come pulsanti (mese, nubi del giorno migliore); sotto, la data scelta. */
  private renderSeasonsRow(): void {
    const show = this.state.imagerySet === S2_SEASONS_ID;
    this.seasonsRow.hidden = !show;
    if (!show) return;
    const m = this.seasons;
    if (m === 'loading' || m === 'error' || m === 'outside') {
      const msg =
        m === 'loading'
          ? 'Cerco il giorno migliore di ogni mese…'
          : m === 'error'
            ? 'Catalogo Copernicus non raggiungibile.'
            : 'Sentinel-2 non disponibile in questa zona.';
      this.seasonsRow.replaceChildren(h('p', { class: 'empty' }, [msg]));
      return;
    }
    const chosen = m.find((x) => x.best?.date === this.seasonSelected)?.best;
    this.seasonsRow.replaceChildren(
      h('span', { class: 'seasons-label' }, ['Mese']),
      h(
        'div',
        { class: 'months', role: 'radiogroup', 'aria-label': 'Mese' },
        m.map(({ month, best }) =>
          h(
            'button',
            {
              type: 'button',
              class: 'month',
              role: 'radio',
              'aria-checked': String(!!best && best.date === this.seasonSelected),
              disabled: !best,
              title: best ? `${fmtDate(best.date)} · nubi ${Math.round(best.cloud)}% sulla scena` : 'Nessun passaggio',
              onclick: () => {
                if (!best) return;
                this.cb.onSeasonDate?.(best);
                this.setSeasons(m, best.date);
              },
            },
            [h('span', { class: 'month-name' }, [fmtMonth(month)]), h('span', { class: 'month-cloud' }, [best ? `${Math.round(best.cloud)}%` : '—'])],
          ),
        ),
      ),
      h('p', { class: 'opt-desc' }, [
        chosen ? `${fmtDate(chosen.date)} · nubi ${Math.round(chosen.cloud)}%. ` : '',
        'Per ogni mese il giorno con meno nubi sulla scena intera (110 km), non solo sulla vista. 10 m per pixel, da zoom 8.',
      ]),
    );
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
      h('p', { class: 'opt-desc' }, ['10 m per pixel, da scala regionale in giù (zoom 8): un giorno è una striscia di satellite di circa 290 km, sotto resta il mosaico 2024. Le nubi indicate sono quelle della scena intera (110 km), non della vista.']),
    );
  }
}
