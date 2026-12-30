import { h } from './dom';

export interface StravaPanelCallbacks {
  connect(): void;
  refresh(): void;
  disconnect(): void;
}

/** Cosa mostra il blocco: deciso dal controllore (src/strava/controller.ts). */
export type StravaView =
  | { kind: 'checking' }
  | { kind: 'unconfigured'; reason: string }
  | { kind: 'disconnected'; message?: string }
  | { kind: 'connected'; name?: string; count: number; savedAt?: number; busy?: string; message?: string };

const num = (n: number) => n.toLocaleString('it-IT');

/** Sezione del Menu per il collegamento a Strava: stato, aggiornamento, scollegamento. Cosa vedere si sceglie sulla mappa. */
export class StravaPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;

  constructor(private readonly cb: StravaPanelCallbacks) {
    this.body = h('div', { class: 'strava-body' });
    this.root = h('div', { class: 'strava' }, [
      h('h2', {}, ['Le mie attività Strava']),
      this.body,
      h('p', { class: 'offline-text strava-powered' }, [
        h('a', { href: 'https://www.strava.com/', target: '_blank', rel: 'noopener' }, ['Powered by Strava']),
        ' · dati visibili solo a te, salvati solo in questo browser',
      ]),
    ]);
    this.render({ kind: 'checking' });
  }

  render(v: StravaView): void {
    const text = (t: string, cls = '') => h('p', { class: `offline-text ${cls}`.trim() }, [t]);
    // Senza credenziali nel Worker (l'API Strava richiede un abbonamento allo sviluppatore) la sezione non si mostra.
    this.root.hidden = v.kind === 'checking' || v.kind === 'unconfigured';
    if (v.kind === 'checking') return this.body.replaceChildren(text('Verifico il collegamento…'));
    if (v.kind === 'unconfigured') return this.body.replaceChildren(text(`Strava non è configurato in questo sito: ${v.reason}.`, 'strava-off'));
    const btn = (label: string, on: () => void, primary = false) => h('button', { type: 'button', class: primary ? 'sheet-btn strava-connect' : 'sheet-btn', onclick: on }, [label]);
    if (v.kind === 'disconnected') {
      return this.body.replaceChildren(
        text('Collega il profilo per vedere le tue tracce in «Le mie attività». Si leggono solo le attività (anche quelle private).'),
        ...(v.message ? [text(v.message, 'strava-msg')] : []),
        h('div', { class: 'offline-actions' }, [btn('Collega Strava', this.cb.connect, true)]),
      );
    }
    const when = v.savedAt ? new Date(v.savedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    this.body.replaceChildren(
      text(`${v.name ? `Collegato come ${v.name}. ` : 'Collegato. '}${num(v.count)} attività con percorso${when ? `, aggiornate il ${when}` : ''}.`),
      ...(v.busy ? [text(v.busy, 'strava-msg')] : []),
      ...(v.message ? [text(v.message, 'strava-msg')] : []),
      h('div', { class: 'offline-actions' }, [...(v.busy ? [] : [btn('Aggiorna', this.cb.refresh)]), btn('Scollega', this.cb.disconnect)]),
    );
  }
}
