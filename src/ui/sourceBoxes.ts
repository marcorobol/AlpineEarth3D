/** Le caselle delle fonti (etichette in basso e pannello «Le mie attività»). */
import type { SourceId } from '../activities/sources';
import { h } from './dom';

export function sourceBoxes(sources: { id: SourceId; label: string; on: boolean }[], toggle: (id: SourceId, on: boolean) => void): HTMLElement[] {
  const alone = sources.filter((s) => s.on).length === 1;
  return sources.map((s) => {
    // L'unica fonte spuntata resta: per non vedere nulla si spegne lo strato.
    const input = h('input', { type: 'checkbox', checked: s.on, disabled: s.on && alone });
    input.addEventListener('change', () => toggle(s.id, input.checked));
    return h('label', {}, [input, s.label]);
  });
}
