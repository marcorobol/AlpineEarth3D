/**
 * Elenco delle attività di tutte le fonti: un tocco inquadra la traccia. Il cestino c'è solo per quelle importate da
 * file (le altre si tolgono scollegando la fonte). A pagine, perché un archivio di Strava ne conta migliaia.
 */
import { SOURCE_LABELS, type ActivityRow } from '../activities/sources';
import { CATEGORIES, fmtActivity, sportCategory } from '../strava/activities';
import { h, svg } from './dom';
import { ICON } from './icons';

/** Righe mostrate per volta. */
export const PAGE = 30;

export function activityList(
  activities: ActivityRow[],
  o: { show(id: string): void; remove(id: string): void; shown: number; more(): void; current?: string | null },
): HTMLElement[] {
  const rows = activities.slice(0, o.shown).map((a) => {
    const cat = CATEGORIES.find((c) => c.id === sportCategory(a.sport)) ?? CATEGORIES[CATEGORIES.length - 1];
    const figures = [fmtActivity.date(a.start), fmtActivity.km(a.distanceM), a.source === 'file' ? '' : SOURCE_LABELS[a.source]].filter(Boolean).join(' · ');
    const open = h('button', { type: 'button', class: 'activity-open', ...(a.id === o.current ? { 'aria-current': 'true' } : {}), onclick: () => o.show(a.id) }, [
      h('span', { class: 'strava-swatch', style: `background:${cat.color}`, title: cat.label }),
      h('span', { class: 'activity-name' }, [a.name]),
      h('span', { class: 'activity-meta' }, [figures]),
    ]);
    const del = a.source === 'file' ? h('button', { type: 'button', class: 'icon-btn activity-delete', title: 'Elimina', 'aria-label': `Elimina ${a.name}`, onclick: () => o.remove(a.id) }, [svg(ICON.trash)]) : null;
    return h('li', {}, [open, del]);
  });
  const rest = activities.length - rows.length;
  return [h('ul', { class: 'activity-list' }, rows), ...(rest > 0 ? [h('button', { type: 'button', class: 'sheet-btn', onclick: o.more }, [`Mostra altre (${rest.toLocaleString('it-IT')})`])] : [])];
}
