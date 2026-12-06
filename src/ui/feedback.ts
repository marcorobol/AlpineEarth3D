import { h } from './dom';

/** Messaggi d'errore raggruppati per fonte: dicono cosa non funziona e cosa si vede al suo posto. */
export class Notices {
  readonly root: HTMLElement;
  private readonly counts = new Map<string, { n: number; fallback: string }>();

  constructor() {
    this.root = h('div', { class: 'notices', role: 'status', 'aria-live': 'polite' });
  }

  report(source: string, fallback: string): void {
    const c = this.counts.get(source) ?? { n: 0, fallback };
    c.n++;
    this.counts.set(source, c);
    this.render();
  }

  private render(): void {
    this.root.replaceChildren(
      ...[...this.counts].map(([src, { n, fallback }]) =>
        h('p', { class: 'notice' }, [`${src}: ${n} ${n === 1 ? 'tessera non caricata' : 'tessere non caricate'}. ${fallback}`]),
      ),
    );
  }
}

/** Pannello misure (nascosto di default). */
export class StatsPanel {
  readonly root: HTMLElement;
  private readonly dl: HTMLElement;

  constructor(visible: boolean) {
    this.dl = h('dl');
    this.root = h('aside', { class: 'stats', hidden: !visible, 'aria-label': 'Misure di prestazione' }, [this.dl]);
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }

  set(rows: [string, string][]): void {
    if (this.root.hidden) return;
    this.dl.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, [k]), h('dd', {}, [v])]));
  }
}
