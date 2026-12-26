import { h, svg } from './dom';
import { ICON } from './icons';

const ROUTES = [
  { card: 'bike', label: 'Bici' },
  { card: 'ski', label: 'Scialpinismo' },
  { card: 'alpine', label: 'Alpinismo' },
] as const;

/**
 * Etichetta in basso per l'itinerario acceso (bici, scialpinismo, alpinismo), con la crocetta per spegnerlo senza
 * riaprire Livelli. Segue la spunta delle schede di Livelli, da qualunque parte cambi.
 */
export function routeChips(layers: HTMLElement, switchOff: (card: string) => void): HTMLElement {
  const root = h('div', { class: 'route-chips' });
  const draw = (): void => {
    const on = ROUTES.filter((r) => layers.querySelector(`[data-card="${r.card}"]`)?.getAttribute('aria-checked') === 'true');
    root.hidden = !on.length;
    root.replaceChildren(
      ...on.map((r) => h('button', { type: 'button', class: 'route-chip', 'aria-label': `Spegni gli itinerari: ${r.label.toLowerCase()}`, onclick: () => switchOff(r.card) }, [r.label, svg(ICON.close)])),
    );
  };
  new MutationObserver(draw).observe(layers, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
  draw();
  return root;
}
