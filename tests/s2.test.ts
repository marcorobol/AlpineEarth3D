import { describe, expect, it } from 'vitest';
import { parseStacDates, pickDefaultDate, s2TileTemplate, seasonForDate, stacSearchBody } from '../src/lib/s2';

const item = (datetime: string, cc: number) => ({ properties: { datetime, 'eo:cloud_cover': cc } });

describe('Sentinel-2 del giorno', () => {
  it('groups scenes per day keeping the least cloudy, newest first', () => {
    const d = parseStacDates({
      features: [item('2026-11-05T10:11:21Z', 10.9), item('2026-11-05T10:11:21Z', 0.5), item('2026-12-05T10:13:21Z', 0), item('2026-11-28T10:12:59Z', 1.3)],
    });
    expect(d).toEqual([
      { date: '2026-12-05', cloud: 0 },
      { date: '2026-11-28', cloud: 1.3 },
      { date: '2026-11-05', cloud: 0.5 },
    ]);
    expect(parseStacDates({})).toEqual([]);
  });

  it('picks the newest clear date, else the newest', () => {
    expect(pickDefaultDate([{ date: '2026-12-05', cloud: 80 }, { date: '2026-12-03', cloud: 8 }])?.date).toBe('2026-12-03');
    expect(pickDefaultDate([{ date: '2026-12-05', cloud: 80 }])?.date).toBe('2026-12-05');
    expect(pickDefaultDate([])).toBeUndefined();
  });

  it('maps months to seasons', () => {
    expect(seasonForDate('2026-12-05')).toBe('inverno');
    expect(seasonForDate('2026-02-28')).toBe('inverno');
    expect(seasonForDate('2026-04-10')).toBe('primavera');
    expect(seasonForDate('2026-11-30')).toBe('estate-autunno');
  });

  it('builds the worker template and the STAC query', () => {
    expect(s2TileTemplate('https://w.dev', '2026-12-05')).toBe('https://w.dev/s2/2026-12-05/{z}/{x}/{y}.png?v=2');
    const b = stacSearchBody(11.8, 46.5, new Date('2026-12-06T00:00:00Z'), 30) as { datetime: string; intersects: unknown };
    expect(b.datetime).toBe('2026-11-06T00:00:00.000Z/2026-12-06T00:00:00.000Z');
    expect(b.intersects).toEqual({ type: 'Point', coordinates: [11.8, 46.5] });
  });
});
