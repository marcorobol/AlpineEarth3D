import { h, svg } from './dom';
import { ICON } from './icons';

const ROUTES = [
  { card: 'bike', label: 'Bici' },
  { card: 'ski', label: 'Scialpinismo' },
  { card: 'alpine', label: 'Alpinismo' },
] as const;

export interface ActivityChips {
  /** Attività importate: senza, le etichette non compaiono. */
  count(): number;
  /** Apre o chiude l'elenco sulla mappa. */
  toggleList(): void;
}

/**
 * Etichette in basso per gli strati accesi che si vogliono spegnere senza riaprire Livelli: itinerario (bici,
 * scialpinismo, alpinismo), heatmap e le mie attività. Quella delle attività apre anche il loro elenco. Seguono la
 * spunta delle schede di Livelli, da qualunque parte cambi.
 */
export function routeChips(layers: HTMLElement, switchOff: (card: string) => void, mine?: ActivityChips): { root: HTMLElement; redraw(): void } {
  const root = h('div', { class: 'route-chips' });
  const on = (card: string): boolean => layers.querySelector(`[data-card="${card}"]`)?.getAttribute('aria-checked') === 'true';
  const off = (card: string, label: string): HTMLElement => h('button', { type: 'button', class: 'route-chip', 'aria-label': `Spegni ${label}`, onclick: () => switchOff(card) }, [label, svg(ICON.close)]);
  const draw = (): void => {
    const chips: HTMLElement[] = ROUTES.filter((r) => on(r.card)).map((r) => off(r.card, r.label));
    if (mine && mine.count() > 0) {
      if (on('heat')) chips.push(off('heat', 'Heatmap'));
      if (on('tracks'))
        chips.push(
          h('span', { class: 'route-chip chip-split' }, [
            h('button', { type: 'button', class: 'chip-open', 'aria-label': 'Apri o chiudi l’elenco delle mie attività', onclick: () => mine.toggleList() }, ['Le mie attività']),
            h('button', { type: 'button', class: 'chip-off', 'aria-label': 'Spegni le mie attività', onclick: () => switchOff('tracks') }, [svg(ICON.close)]),
          ]),
        );
    }
    root.hidden = !chips.length;
    root.replaceChildren(...chips);
  };
  new MutationObserver(draw).observe(layers, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
  draw();
  return { root, redraw: draw };
}
