import type { SportCategory } from '../strava/activities';
import { h } from './dom';

export interface StravaPanelCallbacks {
  connect(): void;
  refresh(): void;
  disconnect(): void;
  fit(): void;
  setShow(show: { tracks: boolean; heat: boolean }): void;
}

/** Cosa mostra la sezione: deciso dal controllore (src/strava/controller.ts). */
export type StravaView =
  | { kind: 'checking' }
  | { kind: 'unconfigured'; reason: string }
  | { kind: 'disconnected'; message?: string }
  | {
      kind: 'connected';
      name?: string;
      count: number;
      savedAt?: number;
      legend: { id: SportCategory; label: string; color: string; count: number }[];
      busy?: string;
      message?: string;
    };

const num = (n: number) => n.toLocaleString('it-IT');

/** Sezione "Strava" del pannello Livelli: collegamento, tracce, mappa di calore. */
export class StravaPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private show: { tracks: boolean; heat: boolean };

  constructor(
    show: { tracks: boolean; heat: boolean },
    private readonly cb: StravaPanelCallbacks,
  ) {
    this.show = { ...show };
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
    const btn = (label: string, on: () => void, primary = false) => h('button', { type: 'button', class: primary ? 'sheet-btn strava-connect' : 'sheet-btn', onclick: on }, [label]);
    if (v.kind === 'checking') {
      this.body.replaceChildren(text('Verifico il collegamento…'));
      return;
    }
    if (v.kind === 'unconfigured') {
      this.body.replaceChildren(text(`Strava non è configurato in questo sito: ${v.reason}.`, 'strava-off'));
      return;
    }
    if (v.kind === 'disconnected') {
      this.body.replaceChildren(
        text('Collega il tuo profilo per vedere sulla mappa 3D le tue tracce e una mappa di calore dei tuoi percorsi. Si leggono solo le attività (anche quelle private).'),
        ...(v.message ? [text(v.message, 'strava-msg')] : []),
        h('div', { class: 'offline-actions' }, [btn('Collega Strava', this.cb.connect, true)]),
      );
      return;
    }
    const sw = (label: string, key: 'tracks' | 'heat') => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked: this.show[key] });
      input.addEventListener('change', () => {
        this.show = { ...this.show, [key]: input.checked };
        this.cb.setShow(this.show);
      });
      return h('label', { class: 'switch' }, [h('span', {}, [label]), input]);
    };
    const when = v.savedAt ? new Date(v.savedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    this.body.replaceChildren(
      text(`${v.name ? `Collegato come ${v.name}. ` : 'Collegato. '}${num(v.count)} attività con percorso${when ? `, aggiornate il ${when}` : ''}.`),
      ...(v.busy ? [text(v.busy, 'strava-msg')] : []),
      ...(v.message ? [text(v.message, 'strava-msg')] : []),
      sw('Tracce per sport', 'tracks'),
      sw('Mappa di calore', 'heat'),
      h(
        'ul',
        { class: 'strava-legend' },
        v.legend.map((c) => h('li', {}, [h('span', { class: 'strava-swatch', style: `background:${c.color}` }), `${c.label} `, h('span', { class: 'strava-n' }, [num(c.count)])])),
      ),
      h('div', { class: 'offline-actions' }, [
        btn('Inquadra le tracce', this.cb.fit),
        ...(v.busy ? [] : [btn('Aggiorna', this.cb.refresh)]),
        btn('Scollega', this.cb.disconnect),
      ]),
    );
  }
}
