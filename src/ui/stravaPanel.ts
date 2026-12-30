import { h } from './dom';

export interface StravaPanelCallbacks {
  connect(): void;
  refresh(): void;
  disconnect(): void;
  /** Interruttore della fonte. */
  toggle(on: boolean): void;
}

/** Cosa mostra il blocco: deciso dal controllore (src/strava/controller.ts). */
export type StravaView =
  | { kind: 'checking' }
  | { kind: 'unconfigured'; reason: string }
  | { kind: 'disconnected'; message?: string }
  | { kind: 'connected'; name?: string; count: number; savedAt?: number; busy?: string; message?: string };

const num = (n: number) => n.toLocaleString('it-IT');

/** La fonte Strava dentro «Le mie attività»: collegamento, stato dell'ultimo aggiornamento, interruttore. */
export class StravaPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private view: StravaView = { kind: 'checking' };

  constructor(
    private enabled: boolean,
    private readonly cb: StravaPanelCallbacks,
  ) {
    this.body = h('div', {});
    this.root = h('div', { class: 'activity-source' }, [
      this.body,
      h('p', { class: 'offline-text strava-powered' }, [
        h('a', { href: 'https://www.strava.com/', target: '_blank', rel: 'noopener' }, ['Powered by Strava']),
        ' · dati visibili solo a te, salvati solo in questo browser',
      ]),
    ]);
    this.render(this.view);
  }

  render(v: StravaView): void {
    this.view = v;
    const text = (t: string, cls = '') => h('p', { class: `offline-text ${cls}`.trim() }, [t]);
    // Senza credenziali nel Worker (l'API Strava richiede un abbonamento allo sviluppatore) la fonte non si mostra.
    this.root.hidden = v.kind === 'checking' || v.kind === 'unconfigured';
    if (v.kind === 'checking') return this.body.replaceChildren(text('Verifico il collegamento…'));
    if (v.kind === 'unconfigured') return this.body.replaceChildren(text(`Strava non è configurato in questo sito: ${v.reason}.`, 'strava-off'));
    const btn = (label: string, on: () => void, primary = false) => h('button', { type: 'button', class: primary ? 'sheet-btn strava-connect' : 'sheet-btn', onclick: on }, [label]);
    if (v.kind === 'disconnected') {
      return this.body.replaceChildren(
        h('strong', {}, ['Strava']),
        text('Collega il profilo per vedere le tue tracce. Si leggono solo le attività (anche quelle private).'),
        ...(v.message ? [text(v.message, 'strava-msg')] : []),
        h('div', { class: 'offline-actions' }, [btn('Collega Strava', this.cb.connect, true)]),
      );
    }
    const input = h('input', { type: 'checkbox', role: 'switch', checked: this.enabled });
    input.addEventListener('change', () => {
      this.enabled = input.checked;
      this.cb.toggle(input.checked);
    });
    const when = v.savedAt ? new Date(v.savedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    this.body.replaceChildren(
      h('label', { class: 'switch' }, [h('span', {}, ['Strava']), input]),
      text(`${v.name ? `Collegato come ${v.name}. ` : 'Collegato. '}${num(v.count)} attività con percorso${when ? `, aggiornate il ${when}` : ''}.`),
      ...(v.busy ? [text(v.busy, 'strava-msg')] : []),
      ...(v.message ? [text(v.message, 'strava-msg')] : []),
      h('div', { class: 'offline-actions' }, [...(v.busy ? [] : [btn('Aggiorna', this.cb.refresh)]), btn('Scollega', this.cb.disconnect)]),
    );
  }
}
