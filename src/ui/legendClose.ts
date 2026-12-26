import { h, svg } from './dom';
import { ICON } from './icons';

/** Crocetta in un angolo della legenda: spegne lo strato senza riaprire Livelli. */
export function legendClose(layer: string, onClose: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'legend-close', title: `Spegni ${layer}`, 'aria-label': `Spegni ${layer}`, onclick: onClose }, [svg(ICON.close)]);
}
