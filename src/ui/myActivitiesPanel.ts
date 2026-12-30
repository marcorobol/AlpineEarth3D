import type { SportCategory } from '../strava/activities';
import type { ActivityRow } from '../activities/sources';
import { activityList, PAGE } from './activityList';
import { h } from './dom';

export interface MyActivitiesCallbacks {
  import(files: File[]): void;
  fit(): void;
  clear(): void;
  show(id: string): void;
  remove(id: string): void;
  filter(category: SportCategory): void;
  /** Interruttore dei file importati. */
  toggleFiles(on: boolean): void;
}

export interface MyActivitiesView {
  /** Attività importate da file. */
  count: number;
  /** Attività di tutte le fonti (anche quelle spente). */
  total: number;
  /** I file importati sono accesi. */
  filesOn: boolean;
  /** Spazio stimato nel browser (caratteri JSON). */
  sizeChars: number;
  legend: { id: SportCategory; label: string; color: string; count: number }[];
  /** Categorie scelte nella legenda (vuoto = tutte). */
  only?: SportCategory[];
  /** Più recenti prima, già filtrate. */
  activities: ActivityRow[];
  busy?: string;
  message?: string;
  /** Attività da cui si è arrivati all'elenco, da evidenziare. */
  current?: string | null;
}

/** Formati accettati dal selettore di file (anche compressi .gz, come nell'archivio Strava). */
export const ACCEPT = '.zip,.gpx,.fit,.tcx,.gz,.csv,application/zip,application/gzip';

const num = (n: number) => n.toLocaleString('it-IT');
const size = (chars: number) => (chars < 1e6 ? `${num(Math.max(1, Math.round(chars / 1e3)))} kB` : `${(chars / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`);

/** "Le mie attività", nella scheda sulla mappa: le fonti, la legenda per sport e l'elenco. Tracce e heatmap si accendono da Livelli. */
export class MyActivitiesPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly input: HTMLInputElement;
  private shown = PAGE;
  private view: MyActivitiesView = { count: 0, total: 0, filesOn: true, sizeChars: 0, legend: [], activities: [] };

  constructor(
    private readonly cb: MyActivitiesCallbacks,
    /** Blocco della fonte Strava (src/ui/stravaPanel.ts). */
    private readonly strava?: HTMLElement,
  ) {
    this.input = h('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, 'aria-label': 'File delle attività' });
    this.input.addEventListener('change', () => {
      const files = [...(this.input.files ?? [])];
      this.input.value = '';
      if (files.length) this.cb.import(files);
    });
    this.body = h('div', { class: 'strava-body' });
    this.root = h('div', { class: 'my-activities' }, [this.input, this.body]);
    this.render(this.view);
  }

  /** Comprende la riga da evidenziare fra quelle mostrate e la porta in vista. */
  reveal(current: string | null): void {
    const at = this.view.activities.findIndex((a) => a.id === current);
    this.shown = Math.max(PAGE, Math.ceil((at + 1) / PAGE) * PAGE);
    this.render({ ...this.view, current });
    this.root.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  render(v: MyActivitiesView): void {
    this.view = v;
    const text = (t: string, cls = '') => h('p', { class: `offline-text ${cls}`.trim() }, [t]);
    const btn = (label: string, on: () => void, primary = false, disabled = false) =>
      h('button', { type: 'button', class: primary ? 'sheet-btn primary' : 'sheet-btn', onclick: on, disabled }, [label]);
    const pick = btn(v.busy ? 'Importazione in corso…' : 'Importa attività', () => this.input.click(), v.total === 0, Boolean(v.busy));
    const status = [...(v.busy ? [text(v.busy, 'strava-msg')] : []), ...(v.message ? [text(v.message, 'strava-msg')] : [])];
    const input = h('input', { type: 'checkbox', role: 'switch', checked: v.filesOn });
    input.addEventListener('change', () => this.cb.toggleFiles(input.checked));
    const files = h('div', { class: 'activity-source' }, [
      v.count ? h('label', { class: 'switch' }, [h('span', {}, ['File importati']), input]) : h('strong', {}, ['File importati']),
      text(
        v.count
          ? `${num(v.count)} attività con percorso, circa ${size(v.sizeChars)} in questo browser.`
          : 'Archivio di Strava (.zip) o file GPX, FIT, TCX (anche .gz) da Garmin, Suunto, Bryton, Komoot…: puoi anche trascinarli sulla mappa. Sono letti solo in questo browser e restano qui.',
      ),
      ...status,
      h('div', { class: 'offline-actions' }, [pick]),
    ]);
    const sources = [files, ...(this.strava ? [this.strava] : []), text('Garmin, Suunto, Bryton: esporta i file e importali.', 'strava-note')];
    if (!v.total) return this.body.replaceChildren(...sources);
    this.body.replaceChildren(
      ...sources,
      h('div', { class: 'offline-actions' }, [btn('Inquadra le tracce', this.cb.fit)]),
      h(
        'ul',
        { class: 'strava-legend' },
        v.legend.map((c) => {
          const on = !v.only?.length || v.only.includes(c.id);
          return h('li', {}, [
            h('button', { type: 'button', class: on ? 'legend-filter' : 'legend-filter off', 'aria-pressed': String(Boolean(v.only?.includes(c.id))), title: `Filtra: ${c.label}`, onclick: () => this.cb.filter(c.id) }, [
              h('span', { class: 'strava-swatch', style: `background:${c.color}` }),
              `${c.label} `,
              h('span', { class: 'strava-n' }, [num(c.count)]),
            ]),
          ]);
        }),
      ),
      ...activityList(v.activities, {
        show: (id) => this.cb.show(id),
        remove: (id) => this.cb.remove(id),
        current: v.current,
        shown: this.shown,
        more: () => {
          this.shown += PAGE;
          this.render(this.view);
        },
      }),
      ...(v.count ? [h('div', { class: 'offline-actions' }, [btn('Elimina le attività importate', this.cb.clear, false, Boolean(v.busy))])] : []),
    );
  }
}
