import { h } from './dom';

/**
 * Messaggi d'errore raggruppati per fonte: dicono cosa non funziona e cosa si vede al suo posto.
 * Ogni avviso scompare da solo dopo HIDE_MS o al tocco; poi la stessa fonte resta muta per MUTE_MS
 * (con la rete instabile le tessere fallite arrivano a raffica e l'avviso tornerebbe subito).
 */
export class Notices {
  static readonly HIDE_MS = 10_000;
  static readonly MUTE_MS = 120_000;
  readonly root: HTMLElement;
  private readonly counts = new Map<string, { n: number; fallback: string }>();
  private readonly messages = new Map<string, string>();
  /** Fonte → istante fino a cui gli errori non vengono mostrati. */
  private readonly muted = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {
    this.root = h('div', { class: 'notices', role: 'status', 'aria-live': 'polite' });
    window.addEventListener('online', () => this.render());
    window.addEventListener('offline', () => this.render());
  }

  report(source: string, fallback: string): void {
    if ((this.muted.get(source) ?? 0) > this.now()) return;
    const c = this.counts.get(source);
    if (c) c.n++;
    else {
      this.counts.set(source, { n: 1, fallback });
      window.setTimeout(() => this.dismiss(source), Notices.HIDE_MS);
    }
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

  private dismiss(source: string): void {
    if (!this.counts.delete(source)) return;
    this.muted.set(source, this.now() + Notices.MUTE_MS);
    this.render();
  }

  private render(): void {
    const close = (onclick: () => void, text: string) =>
      h('p', { class: 'notice', title: 'Tocca per chiudere', onclick }, [text]);
    // Senza rete le tessere mancanti sono quelle mai viste (o scaricate): non è un guasto delle fonti.
    const offline = !navigator.onLine && this.counts.size > 0;
    this.root.replaceChildren(
      ...(offline ? [close(() => [...this.counts.keys()].forEach((k) => this.dismiss(k)), 'Senza rete: si vedono solo le zone già visitate o scaricate.')] : []),
      ...[...this.messages].map(([key, t]) => close(() => (this.messages.delete(key), this.render()), t)),
      ...[...this.counts].map(([src, { n, fallback }]) =>
        // Un tocco chiude tutti gli avvisi delle tessere (spesso arrivano a coppie, es. AGEA 2023 e 2024).
        close(() => [...this.counts.keys()].forEach((k) => this.dismiss(k)), `${src}: ${n} ${n === 1 ? 'tessera non caricata' : 'tessere non caricate'}. ${fallback}`),
      ),
    );
  }
}

/** Pannello misure (nascosto di default). */
export class StatsPanel {
  readonly root: HTMLElement;
  private readonly dl: HTMLElement;

  constructor(visible: boolean, onClose: () => void) {
    this.dl = h('dl');
    const close = h('button', { type: 'button', class: 'stats-close', 'aria-label': 'Chiudi le misure di prestazione', onclick: onClose }, ['×']);
    this.root = h('aside', { class: 'stats', hidden: !visible, 'aria-label': 'Misure di prestazione' }, [this.dl, close]);
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }

  set(rows: [string, string][]): void {
    if (this.root.hidden) return;
    this.dl.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, [k]), h('dd', {}, [v])]));
  }
}
