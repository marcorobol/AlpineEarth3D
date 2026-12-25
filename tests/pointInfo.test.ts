import { describe, expect, it, vi } from 'vitest';
import { PressDetector, PRESS_MS } from '../src/map/longPress';
import { slopeText, terrainAt } from '../src/map/pointInfo';
import { describePlace } from '../src/map/locality';
import { buildShareUrl, parseShareHash, type ShareExtra } from '../src/lib/shareState';

describe('pressione prolungata', () => {
  const make = () => {
    vi.useFakeTimers();
    const fire = vi.fn();
    return { fire, p: new PressDetector(fire) };
  };

  it('scatta se il dito resta fermo', () => {
    const { fire, p } = make();
    p.down(1, 10, 10);
    p.move(1, 14, 12);
    vi.advanceTimersByTime(PRESS_MS);
    expect(fire).toHaveBeenCalledWith(10, 10);
  });

  it('non scatta trascinando, alzando il dito o con due dita', () => {
    const { fire, p } = make();
    p.down(1, 10, 10);
    p.move(1, 30, 10);
    vi.advanceTimersByTime(PRESS_MS);
    p.up(1);
    p.down(1, 10, 10);
    p.up(1);
    vi.advanceTimersByTime(PRESS_MS);
    p.down(1, 10, 10);
    p.down(2, 80, 80);
    vi.advanceTimersByTime(PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
  });
});

describe('terreno nel punto', () => {
  // Piano che sale di 1 m per metro verso sud (quindi scende a nord), celle di 2 m.
  const n = 16;
  const heights = Float32Array.from({ length: n * n }, (_, k) => 1000 + Math.floor(k / n) * 2);

  it('quota, pendenza ed esposizione, anche sul bordo della tessera', () => {
    for (const [x, y] of [[8, 8], [0, 0], [15, 15]]) {
      const t = terrainAt(heights, n, x, y, 2);
      expect(t.elevation).toBe(1000 + y * 2);
      expect(t.slope).toBeCloseTo(45);
      expect(t.aspect).toBeCloseTo(0);
    }
    expect(slopeText(terrainAt(heights, n, 8, 8, 2))).toBe('pendenza 45°, verso nord');
  });

  it('dato mancante e piano', () => {
    expect(slopeText(terrainAt(new Float32Array(n * n).fill(NaN), n, 3, 3, 2))).toBe('pendenza non disponibile');
    expect(slopeText(terrainAt(new Float32Array(n * n).fill(100), n, 3, 3, 2))).toBe('pendenza 0°, quasi in piano');
  });

  it('il link porta il punto', () => {
    const flags = {} as ShareExtra['flags'];
    const url = buildShareUrl('https://x.test/', '#1/2/3', { set: 'recenti', flags, sport: 'hiking', light: 'sun', palette: 'soglie', pin: [46.50851, 11.82851] });
    expect(parseShareHash(url.slice(url.indexOf('#'))).extra?.pin).toEqual([46.50851, 11.82851]);
    expect(parseShareHash('#1/2/3&pt=abc').extra?.pin).toBeUndefined();
  });
});

describe('località del punto', () => {
  const points = [{ name: 'Piz Boè', kind: 'peak', lng: 11.8279, lat: 46.5089 }];

  it('il posto in cui si è, altrimenti il più vicino entro 3 km, altrimenti niente', () => {
    expect(describePlace(11.828, 46.5088, points)).toBe('Piz Boè');
    expect(describePlace(11.828, 46.527, points)).toBe('Piz Boè, a 2 km');
    expect(describePlace(11.9, 46.6, points)).toBe('');
  });
});
