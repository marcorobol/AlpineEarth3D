/**
 * Le fonti di «Le mie attività» (file importati, Strava, Intervals.icu). Dati e strati restano separati per fonte
 * (i termini di Strava limitano la combinazione dei suoi dati): si uniscono solo le righe a schermo.
 */
import type { ActivitySummary } from '../strava/activities';

export type SourceId = 'file' | 'strava' | 'intervals';
export type LinkedId = Exclude<SourceId, 'file'>;
export const LINKED_IDS: readonly LinkedId[] = ['strava', 'intervals'];

export const SOURCE_LABELS: Record<SourceId, string> = { file: 'File importati', strava: 'Strava', intervals: 'Intervals.icu' };

/** Una riga dell'elenco: l'id porta la fonte, perché fonti diverse possono usare lo stesso id. */
export interface ActivityRow {
  id: string;
  source: SourceId;
  name: string;
  sport: string;
  start: string;
  distanceM: number;
}

export const rowId = (source: SourceId, id: string | number): string => `${source}:${id}`;

export function splitRowId(row: string): { source: SourceId; id: string } {
  const i = row.indexOf(':');
  return { source: row.slice(0, i) as SourceId, id: row.slice(i + 1) };
}

/** Righe di più fonti, le più recenti prima. */
export function mergeRows(lists: [SourceId, ActivitySummary[]][]): ActivityRow[] {
  return lists
    .flatMap(([source, list]) => list.map((a) => ({ id: rowId(source, a.id), source, name: a.name, sport: a.sport, start: a.start, distanceM: a.distanceM })))
    .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : a.id < b.id ? -1 : 1));
}

/** Fino al 2026-12-30 Strava aveva due interruttori propri: spenti entrambi vale «fonte spenta». */
export const legacyStravaOn = (saved: { stravaTracks?: boolean; stravaHeat?: boolean }): boolean => !(saved.stravaTracks === false && !saved.stravaHeat);
