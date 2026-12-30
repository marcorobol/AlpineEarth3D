import { h, svg } from './dom';
import { ICON } from './icons';
import type { SourceId } from '../activities/sources';

const ROUTES = [
  { card: 'bike', label: 'Bici' },
  { card: 'ski', label: 'Scialpinismo' },
  { card: 'alpine', label: 'Alpinismo' },
] as const;

export interface ActivityChips {
  /** Attività di tutte le fonti: senza, le etichette non compaiono. */
  count(): number;
  /** Apre o chiude l'elenco sulla mappa. */
  toggleList(): void;
  /** Le fonti fra cui scegliere; vuoto se ce n'è una sola. */
  sources(): { id: SourceId; label: string; on: boolean }[];
  toggleSource(id: SourceId, on: boolean): void;
}

/**
 * Etichette in basso per gli strati accesi che si vogliono spegnere senza riaprire Livelli: itinerario (bici,
 * scialpinismo, alpinismo), heatmap e le mie attività. Quella delle attività apre anche il loro elenco; con più fonti
 * (file, Strava…) le due hanno sotto le caselle per scegliere quali mostrare. Seguono la spunta delle schede di Livelli,
 * da qualunque parte cambi.
 */
export function routeChips(layers: HTMLElement, switchOff: (card: string) => void, mine?: ActivityChips): { root: HTMLElement; redraw(): void } {
  const root = h('div', { class: 'route-chips' });
  const on = (card: string): boolean => layers.querySelector(`[data-card="${card}"]`)?.getAttribute('aria-checked') === 'true';
  const off = (card: string, label: string): HTMLElement => h('button', { type: 'button', class: 'route-chip', 'aria-label': `Spegni ${label}`, onclick: () => switchOff(card) }, [label, svg(ICON.close)]);

  /** Etichetta di heatmap o attività: nome (che per le attività apre l'elenco), ✕ e, con più fonti, le caselle. */
  const activity = (m: ActivityChips, card: 'heat' | 'tracks', label: string): HTMLElement => {
    const name =
      card === 'tracks'
        ? h('button', { type: 'button', class: 'chip-open', 'aria-label': 'Apri o chiudi l’elenco delle mie attività', onclick: () => m.toggleList() }, [label])
        : h('span', { class: 'chip-open' }, [label]);
    const head = h('span', { class: 'route-chip chip-split' }, [name, h('button', { type: 'button', class: 'chip-off', 'aria-label': `Spegni ${label.toLowerCase()}`, onclick: () => switchOff(card) }, [svg(ICON.close)])]);
    const sources = m.sources();
    if (!sources.length) return head;
    const alone = sources.filter((s) => s.on).length === 1;
    const boxes = sources.map((s) => {
      // L'unica fonte spuntata resta: per non vedere nulla c'è la ✕.
      const input = h('input', { type: 'checkbox', checked: s.on, disabled: s.on && alone });
      input.addEventListener('change', () => m.toggleSource(s.id, input.checked));
      return h('label', {}, [input, s.label]);
    });
    head.classList.remove('route-chip');
    return h('div', { class: 'chip-group' }, [head, h('div', { class: 'chip-sources' }, boxes)]);
  };

  const draw = (): void => {
    const chips: HTMLElement[] = ROUTES.filter((r) => on(r.card)).map((r) => off(r.card, r.label));
    if (mine && mine.count() > 0) {
      if (on('heat')) chips.push(activity(mine, 'heat', 'Heatmap'));
      if (on('tracks')) chips.push(activity(mine, 'tracks', 'Le mie attività'));
    }
    root.hidden = !chips.length;
    root.replaceChildren(...chips);
  };
  new MutationObserver(draw).observe(layers, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
  draw();
  return { root, redraw: draw };
}
