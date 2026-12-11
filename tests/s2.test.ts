import { describe, expect, it } from 'vitest';
import { bestPerMonth, lastFullMonths, parseStacDates, pickDefaultDate, s2TileTemplate, searchS2Range, seasonForDate, stacSearchBody } from '../src/lib/s2';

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

  it('seasons: the 12 full months before today', () => {
    const { from, to } = lastFullMonths(new Date('2026-12-11T20:00:00Z'));
    expect(from.toISOString()).toBe('2025-12-01T00:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('seasons: least cloudy day per month, newest on ties, null without passes', () => {
    const dates = [
      { date: '2026-01-20', cloud: 0 },
      { date: '2026-01-05', cloud: 0 },
      { date: '2026-01-10', cloud: 30 },
      { date: '2025-12-28', cloud: 12 },
      { date: '2025-12-03', cloud: 4.5 },
    ];
    const m = bestPerMonth(dates, new Date('2025-12-01T00:00:00Z'), 3);
    expect(m).toEqual([
      { month: '2025-12', best: { date: '2025-12-03', cloud: 4.5 } },
      { month: '2026-01', best: { date: '2026-01-20', cloud: 0 } },
      { month: '2026-02', best: null },
    ]);
  });

  it('follows the catalogue pages (POST "next" link)', async () => {
    const pages = [
      { features: [item('2026-11-05T10:11:21Z', 3)], links: [{ rel: 'next', href: 'https://stac.example/v1/search', method: 'POST', body: { token: 't' } }] },
      { features: [item('2026-01-05T10:11:21Z', 0)], links: [] },
    ];
    const calls: { url: string; body: unknown }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify(pages[calls.length - 1]));
    }) as unknown as typeof fetch;
    const d = await searchS2Range(11.8, 46.5, new Date('2025-12-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'), fetchFn);
    expect(d.map((x) => x.date)).toEqual(['2026-11-05', '2026-01-05']);
    expect(calls[1]).toEqual({ url: 'https://stac.example/v1/search', body: { token: 't' } });
  });

  it('the dated source declares the zoom range the worker serves (z8–14)', async () => {
    const { MIN_Z, MAX_Z } = await import('../worker/s2');
    const { S2_RECENT } = await import('../src/config/sources');
    expect([S2_RECENT.minzoom, S2_RECENT.maxzoom]).toEqual([MIN_Z, MAX_Z]);
  });
});
