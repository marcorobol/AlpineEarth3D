import { h } from './dom';
import { ACCEPT } from './myActivitiesPanel';

export interface IntervalsPanelCallbacks {
  /** `upload`: chiedere anche il permesso di caricare. */
  connect(upload: boolean): void;
  refresh(): void;
  disconnect(): void;
  /** File scelti: si importano qui e si propone di caricarli. */
  upload(files: File[]): void;
  stopUpload(): void;
}

export type IntervalsView = { busy?: string; message?: string } & (
  | { kind: 'disconnected' }
  | { kind: 'connected'; name?: string; count: number; note?: string; syncedAt?: number; canUpload: boolean; uploading: boolean; expired: boolean }
);

const num = (n: number) => n.toLocaleString('it-IT');

/** Sezione del Menu per Intervals.icu, come quella di Strava: collegamento, aggiornamento, caricamento dei file. */
export class IntervalsPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly input: HTMLInputElement;
  private wantUpload = true;

  constructor(private readonly cb: IntervalsPanelCallbacks) {
    this.input = h('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, 'aria-label': 'File da caricare su Intervals.icu' });
    this.input.addEventListener('change', () => {
      const files = [...(this.input.files ?? [])];
      this.input.value = '';
      if (files.length) this.cb.upload(files);
    });
    this.body = h('div', { class: 'strava-body' });
    this.root = h('div', { class: 'strava intervals' }, [
      h('h2', {}, ['Le mie attività Intervals.icu']),
      this.input,
      this.body,
      h('p', { class: 'offline-text strava-powered' }, [h('a', { href: 'https://intervals.icu/', target: '_blank', rel: 'noopener' }, ['Intervals.icu']), ' · dati visibili solo a te, salvati solo in questo browser']),
    ]);
    this.render({ kind: 'disconnected' });
  }

  render(v: IntervalsView): void {
    const text = (t: string, cls = '') => h('p', { class: `offline-text ${cls}`.trim() }, [t]);
    const btn = (label: string, on: () => void, primary = false) => h('button', { type: 'button', class: primary ? 'sheet-btn primary' : 'sheet-btn', onclick: on }, [label]);
    const status = [...(v.busy ? [text(v.busy, 'strava-msg')] : []), ...(v.message ? [text(v.message, 'strava-msg')] : [])];
    if (v.kind === 'disconnected') {
      const input = h('input', { type: 'checkbox', role: 'switch', checked: this.wantUpload });
      input.addEventListener('change', () => (this.wantUpload = input.checked));
      this.body.replaceChildren(
        text('Collega il profilo per vedere le tue tracce in «Le mie attività» e, se vuoi, caricare là i file che importi qui.'),
        ...status,
        ...(v.busy
          ? []
          : [h('label', { class: 'switch' }, [h('span', {}, ['Permetti anche di caricare attività']), input]), h('div', { class: 'offline-actions' }, [btn('Collega Intervals.icu', () => this.cb.connect(this.wantUpload), true)])]),
      );
      return;
    }
    const when = v.syncedAt ? new Date(v.syncedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    const actions = v.uploading
      ? [btn('Interrompi', this.cb.stopUpload)]
      : v.busy
        ? []
        : [
            ...(v.expired ? [btn('Ricollega', () => this.cb.connect(true), true)] : [...(v.canUpload ? [btn('Carica attività', () => this.input.click())] : []), btn('Aggiorna', this.cb.refresh)]),
            btn('Scollega', this.cb.disconnect),
          ];
    this.body.replaceChildren(
      text(`${v.name ? `Collegato come ${v.name}. ` : 'Collegato. '}${num(v.count)} attività con percorso${when ? `, aggiornate il ${when}` : ''}.`),
      ...status,
      ...(v.note && !v.busy ? [text(v.note)] : []),
      ...(v.expired || v.canUpload ? [] : [text('Solo lettura: per caricare le attività scollega e ricollega con il permesso acceso.')]),
      ...(v.canUpload && !v.busy ? [text('«Carica attività»: archivio di Strava (.zip) o file GPX, FIT, TCX. Si aggiungono anche qui; prima di inviare ti chiediamo conferma.')] : []),
      h('div', { class: 'offline-actions' }, actions),
    );
  }
}
