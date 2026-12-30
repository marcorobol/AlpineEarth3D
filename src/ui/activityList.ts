/**
 * Elenco delle attività importate (menu e scheda sulla mappa): un tocco inquadra la traccia, il cestino la elimina.
 * A pagine, perché un archivio di Strava ne conta migliaia.
 */
import { CATEGORIES, fmtActivity, sportCategory } from '../strava/activities';
import { h, svg } from './dom';
import { ICON } from './icons';

export interface ActivityRow {
  id: string;
  name: string;
  sport: string;
  start: string;
  distanceM: number;
}

/** Righe mostrate per volta. */
export const PAGE = 30;

export function activityList(
  activities: ActivityRow[],
  o: { show(id: string): void; remove(id: string): void; shown: number; more(): void; current?: string | null },
): HTMLElement[] {
  const rows = activities.slice(0, o.shown).map((a) => {
    const cat = CATEGORIES.find((c) => c.id === sportCategory(a.sport)) ?? CATEGORIES[CATEGORIES.length - 1];
    const open = h('button', { type: 'button', class: 'activity-open', ...(a.id === o.current ? { 'aria-current': 'true' } : {}), onclick: () => o.show(a.id) }, [
      h('span', { class: 'strava-swatch', style: `background:${cat.color}`, title: cat.label }),
      h('span', { class: 'activity-name' }, [a.name]),
      h('span', { class: 'activity-meta' }, [[fmtActivity.date(a.start), fmtActivity.km(a.distanceM)].filter(Boolean).join(' · ')]),
    ]);
    const del = h('button', { type: 'button', class: 'icon-btn activity-delete', title: 'Elimina', 'aria-label': `Elimina ${a.name}`, onclick: () => o.remove(a.id) }, [svg(ICON.trash)]);
    return h('li', {}, [open, del]);
  });
  const rest = activities.length - rows.length;
  return [h('ul', { class: 'activity-list' }, rows), ...(rest > 0 ? [h('button', { type: 'button', class: 'sheet-btn', onclick: o.more }, [`Mostra altre (${rest.toLocaleString('it-IT')})`])] : [])];
}
