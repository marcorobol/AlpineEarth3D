import { describe, expect, it } from 'vitest';
import { buildShareUrl, fitTrack, MAX_TRACK_CHARS, packTrack, parseShareHash, unpackTrack, type ShareExtra } from '../src/lib/shareState';

const flags = { terrainDsm: true, hillshade: false, sun: true, labels: true, trails: false, roads: false, ski: true, alpine: false, contours: false, slope: true, snow: true, wetSnow: false, avalanche: true, aspect: false };
const base: ShareExtra = { set: 'recenti', flags, sport: 'hiking', light: 'sun', palette: 'soglie', sunDay: '2026-12-23', sunMinutes: 615, route: 's.1234' };

describe('link di condivisione', () => {
  it('andata e ritorno di inquadratura, strati, sole e itinerario', () => {
    const url = buildShareUrl('https://x.test/app/', '#14.3/46.5/11.8/-130/72', base);
    const { view, extra } = parseShareHash(url.slice(url.indexOf('#')));
    expect(view).toBe('#14.3/46.5/11.8/-130/72');
    expect(extra).toMatchObject({ set: 'recenti', flags, sunDay: '2026-12-23', sunMinutes: 615, route: 's.1234' });
  });

  it('un hash normale resta com’è', () => {
    expect(parseShareHash('#14/46/11')).toEqual({ view: '#14/46/11', extra: null });
  });

  it('traccia: stessi punti entro 1 m, anche con coordinate negative', () => {
    const t: [number, number][] = [[11.80634, 46.50852], [11.8071, 46.5079], [-149.5, -63.1]];
    expect(unpackTrack(packTrack(t))).toEqual(t);
  });

  it('una traccia lunga si semplifica entro il limite e tiene gli estremi', () => {
    const t = Array.from({ length: 20000 }, (_, i): [number, number] => [11 + i * 0.00002, 46 + Math.sin(i / 30) * 0.002]);
    const s = fitTrack(t);
    expect(s.length).toBeLessThanOrEqual(MAX_TRACK_CHARS);
    const u = unpackTrack(s);
    expect(u[0][0]).toBeCloseTo(11, 4);
    expect(u.at(-1)![0]).toBeCloseTo(t.at(-1)![0], 4);
  });

  it('valori non validi ignorati', () => {
    const { extra } = parseShareHash('#1/2/3&r=../x&d=oggi&m=10&tr=%21%21');
    expect(extra?.route).toBeUndefined();
    expect(extra?.sunDay).toBeUndefined();
    expect(extra?.track).toBeUndefined();
  });
});
