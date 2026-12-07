import { h } from './dom';

/** Messaggi d'errore raggruppati per fonte: dicono cosa non funziona e cosa si vede al suo posto. */
export class Notices {
  readonly root: HTMLElement;
  private readonly counts = new Map<string, { n: number; fallback: string }>();
  private readonly messages = new Map<string, string>();

  constructor() {
    this.root = h('div', { class: 'notices', role: 'status', 'aria-live': 'polite' });
    window.addEventListener('online', () => this.render());
    window.addEventListener('offline', () => this.render());
  }

  report(source: string, fallback: string): void {
    const c = this.counts.get(source) ?? { n: 0, fallback };
    c.n++;
    this.counts.set(source, c);
    this.render();
  }

  /** Messaggio libero (es. geolocalizzazione), che sostituisce il precedente con la stessa chiave e scompare da solo. */
  message(key: string, text: string, ms = 8000): void {
    this.messages.set(key, text);
    this.render();
    window.setTimeout(() => {
      if (this.messages.get(key) === text) {
        this.messages.delete(key);
        this.render();
      }
    }, ms);
  }

  private render(): void {
    // Senza rete le tessere mancanti sono quelle mai viste (o scaricate): non è un guasto delle fonti.
    const offline = !navigator.onLine && this.counts.size > 0;
    this.root.replaceChildren(
      ...(offline ? [h('p', { class: 'notice' }, ['Senza rete: si vedono solo le zone già visitate o scaricate.'])] : []),
      ...[...this.messages.values()].map((t) => h('p', { class: 'notice' }, [t])),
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
