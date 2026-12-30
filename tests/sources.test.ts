import { describe, expect, it } from 'vitest';
import { legacyStravaOn, mergeRows, rowId, splitRowId } from '../src/activities/sources';

const a = (id: string | number, start: string) => ({ id, name: `n${id}`, sport: 'Hike', start, distanceM: 1, gainM: 0, movingS: 0, polyline: 'x' });

describe('fonti delle attività', () => {
  it('unisce le righe, le più recenti prima, con la fonte nell’id', () => {
    const rows = mergeRows([['file', [a('t1', '2026-01-01')]], ['strava', [a(1, '2026-02-01')]]]);
    expect(rows.map((r) => [r.id, r.source])).toEqual([['strava:1', 'strava'], ['file:t1', 'file']]);
  });
  it('l’id di riga si scompone', () => {
    expect(splitRowId(rowId('file', 'fa:b.gpx'))).toEqual({ source: 'file', id: 'fa:b.gpx' });
  });
  it('chi aveva spento tutti gli interruttori di Strava trova la fonte spenta', () => {
    expect(legacyStravaOn({})).toBe(true);
    expect(legacyStravaOn({ stravaTracks: false, stravaHeat: false })).toBe(false);
    expect(legacyStravaOn({ stravaTracks: false, stravaHeat: true })).toBe(true);
  });
});
