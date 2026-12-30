import { CATEGORIES, fmtActivity, sportCategory, type SportCategory } from '../strava/activities';
import { svg } from './dom';
import { ICON } from './icons';
import { h } from './dom';

export interface MyActivitiesCallbacks {
  import(files: File[]): void;
  fit(): void;
  clear(): void;
  setShow(show: { tracks: boolean; heat: boolean }): void;
  show(id: string): void;
  remove(id: string): void;
}

export interface MyActivitiesView {
  count: number;
  /** Spazio stimato nel browser (caratteri JSON). */
  sizeChars: number;
  legend: { id: SportCategory; label: string; color: string; count: number }[];
  /** Più recenti prima. */
  activities: { id: string; name: string; sport: string; start: string; distanceM: number }[];
  busy?: string;
  message?: string;
}

/** Formati accettati dal selettore di file (anche compressi .gz, come nell'archivio Strava). */
export const ACCEPT = '.zip,.gpx,.fit,.tcx,.gz,.csv,application/zip,application/gzip';

/** Righe dell'elenco mostrate per volta: un archivio di Strava ne conta migliaia. */
const PAGE = 30;

const num = (n: number) => n.toLocaleString('it-IT');
const size = (chars: number) => (chars < 1e6 ? `${num(Math.max(1, Math.round(chars / 1e3)))} kB` : `${(chars / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`);

/** Sezione "Le mie attività" del pannello Livelli: importazione da file, tracce per sport, mappa di calore. */
export class MyActivitiesPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly input: HTMLInputElement;
  private show: { tracks: boolean; heat: boolean };
  private shown = PAGE;
  private view: MyActivitiesView = { count: 0, sizeChars: 0, legend: [], activities: [] };

  constructor(
    show: { tracks: boolean; heat: boolean },
    private readonly cb: MyActivitiesCallbacks,
  ) {
    this.show = { ...show };
    this.input = h('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, 'aria-label': 'File delle attività' });
    this.input.addEventListener('change', () => {
      const files = [...(this.input.files ?? [])];
      this.input.value = '';
      if (files.length) this.cb.import(files);
    });
    this.body = h('div', { class: 'strava-body' });
    this.root = h('div', { class: 'strava my-activities' }, [h('h2', {}, ['Le mie attività']), this.input, this.body]);
    this.render(this.view);
  }

  private list(activities: MyActivitiesView['activities']): HTMLElement[] {
    const rows = activities.slice(0, this.shown).map((a) => {
      const cat = CATEGORIES.find((c) => c.id === sportCategory(a.sport)) ?? CATEGORIES[CATEGORIES.length - 1];
      const open = h('button', { type: 'button', class: 'activity-open', onclick: () => this.cb.show(a.id) }, [
        h('span', { class: 'strava-swatch', style: `background:${cat.color}`, title: cat.label }),
        h('span', { class: 'activity-name' }, [a.name]),
        h('span', { class: 'activity-meta' }, [[fmtActivity.date(a.start), fmtActivity.km(a.distanceM)].filter(Boolean).join(' · ')]),
      ]);
      const del = h('button', { type: 'button', class: 'icon-btn activity-delete', title: 'Elimina', 'aria-label': `Elimina ${a.name}`, onclick: () => this.cb.remove(a.id) }, [svg(ICON.trash)]);
      return h('li', {}, [open, del]);
    });
    const rest = activities.length - rows.length;
    const more = () => {
      this.shown += PAGE;
      this.render(this.view);
    };
    return [
      h('ul', { class: 'activity-list' }, rows),
      ...(rest > 0 ? [h('button', { type: 'button', class: 'sheet-btn', onclick: more }, [`Mostra altre (${num(rest)})`])] : []),
    ];
  }

  render(v: MyActivitiesView): void {
    this.view = v;
    const text = (t: string, cls = '') => h('p', { class: `offline-text ${cls}`.trim() }, [t]);
    const btn = (label: string, on: () => void, primary = false, disabled = false) =>
      h('button', { type: 'button', class: primary ? 'sheet-btn primary' : 'sheet-btn', onclick: on, disabled }, [label]);
    const pick = btn(v.busy ? 'Importazione in corso…' : 'Importa attività', () => this.input.click(), v.count === 0, Boolean(v.busy));
    const sw = (label: string, key: 'tracks' | 'heat') => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked: this.show[key] });
      input.addEventListener('change', () => {
        this.show = { ...this.show, [key]: input.checked };
        this.cb.setShow(this.show);
      });
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };
    const status = [...(v.busy ? [text(v.busy, 'strava-msg')] : []), ...(v.message ? [text(v.message, 'strava-msg')] : [])];
    if (!v.count) {
      this.body.replaceChildren(
        text(
          'Importa l’archivio di Strava (.zip) o file GPX, FIT, TCX (anche .gz) da Garmin, Komoot, Suunto…: vedrai le tue tracce sul 3D e una mappa di calore dei tuoi percorsi. Puoi anche trascinare i file sulla mappa.',
        ),
        text('I file sono letti solo in questo browser e restano qui: non vengono inviati a nessuno.', 'strava-note'),
        ...status,
        h('div', { class: 'offline-actions' }, [pick]),
      );
      return;
    }
    this.body.replaceChildren(
      text(`${num(v.count)} attività con percorso, circa ${size(v.sizeChars)} in questo browser.`),
      ...status,
      sw('Tracce per sport', 'tracks'),
      sw('Mappa di calore', 'heat'),
      h(
        'ul',
        { class: 'strava-legend' },
        v.legend.map((c) => h('li', {}, [h('span', { class: 'strava-swatch', style: `background:${c.color}` }), `${c.label} `, h('span', { class: 'strava-n' }, [num(c.count)])])),
      ),
      ...this.list(v.activities),
      h('div', { class: 'offline-actions' }, [btn('Inquadra le tracce', this.cb.fit), pick, btn('Elimina le attività importate', this.cb.clear, false, Boolean(v.busy))]),
    );
  }
}
