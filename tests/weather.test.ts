import { describe, expect, it } from 'vitest';
import { CellCache, CELL_TTL_MS } from '../src/weather/cellCache';
import { cellSize, gridCells, needsGrid } from '../src/weather/grid';
import { byDay, forecastUrl, parseForecast, POINT_VARS, rateLimit, weatherSymbol } from '../src/weather/openMeteo';
import { invert4, multiply4, topOpacity } from '../src/weather/rainVolume';
import { tileRule } from '../src/sw/policy';

describe('Open-Meteo', () => {
  it('URL: coordinate a 3 decimali, quota, al più 10 variabili (una chiamata a punto)', () => {
    const u = new URL(forecastUrl([{ lat: 46.508512, lng: 11.828512, elevation: 3150.4 }, { lat: 46, lng: 11, elevation: 200 }], POINT_VARS, 7));
    expect(u.searchParams.get('latitude')).toBe('46.509,46.000');
    expect(u.searchParams.get('elevation')).toBe('3150,200');
    expect(u.searchParams.get('hourly')!.split(',').length).toBeLessThanOrEqual(10);
    expect(u.searchParams.get('forecast_days')).toBe('7');
  });

  it('raggruppa per giorno, somma pioggia e neve, tollera valori mancanti', () => {
    const time = Array.from({ length: 48 }, (_, i) => `2026-12-${24 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`);
    const [h] = parseForecast({ hourly: { time, temperature_2m: time.map((_, i) => (i === 3 ? null : i % 24)), precipitation: time.map(() => 0.5), weather_code: time.map((_, i) => (i === 12 ? 61 : 1)) } });
    const days = byDay(h);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ date: '2026-12-24', min: 0, max: 23, rain: 12, snow: 0, code: 61 });
    expect(days[0].slots).toHaveLength(8);
    expect(days[0].slots[1]).toMatchObject({ hour: '03:00', temp: null, rain: 1.5, gust: null });
    expect(() => parseForecast({ error: true })).toThrow();
    expect(weatherSymbol(days[0].code)[1]).toBe('pioggia');
  });

  it('il service worker non salva le previsioni', () => {
    expect(tileRule(new URL('https://api.open-meteo.com/v1/forecast?latitude=46'))).toBeNull();
  });
});

describe('griglia e volume', () => {
  it('celle da 2 km da vicino, più grandi da lontano', () => {
    expect(cellSize(13, 46.5, 1200)).toBe(2000);
    expect(cellSize(9, 46.5, 1200)).toBe(16000);
  });

  it('reticolo fisso: spostandosi di poco le celle restano le stesse', () => {
    const a = gridCells(11, 46.2, 8, 2000);
    const b = gridCells(11.03, 46.2, 8, 2000);
    expect(a.cells).toHaveLength(64);
    expect(a.cells[0].lat).toBeGreaterThan(a.cells[63].lat);
    expect(a.cells[0].lng).toBeLessThan(a.cells[63].lng);
    const keys = new Set(a.cells.map((c) => c.key));
    expect(b.cells.filter((c) => keys.has(c.key)).length).toBeGreaterThanOrEqual(48);
  });

  it('nuova griglia solo dopo due celle o se cambia la cella', () => {
    const prev = { lng: 11, lat: 46, cellM: 2000 };
    expect(needsGrid(prev, 11.005, 46, 2000)).toBe(false);
    expect(needsGrid(prev, 11.1, 46, 2000)).toBe(true);
    expect(needsGrid(prev, 11, 46, 4000)).toBe(true);
  });

  it('le celle scaricate valgono un’ora, anche dopo una ricarica', () => {
    let now = 0;
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    new CellCache(store, () => now).put([['a', { time: [], values: {} }]]);
    expect(new CellCache(store, () => now).get('a')).toBeDefined();
    now = CELL_TTL_MS;
    expect(new CellCache(store, () => now).get('a')).toBeUndefined();
  });

  it('limite superato: si aspetta secondo il tipo', () => {
    const now = Date.UTC(2026, 11, 24, 10, 30);
    expect(rateLimit('Daily API request limit exceeded.', now).until).toBe(Date.UTC(2026, 11, 25));
    expect(rateLimit('Hourly API request limit exceeded.', now).until).toBe(Date.UTC(2026, 11, 24, 11));
    expect(rateLimit('Minutely API request limit exceeded.', now).until).toBe(now + 65_000);
  });

  it('opacità crescente con la pioggia e inversa della matrice', () => {
    expect(topOpacity(0)).toBe(0);
    expect(topOpacity(1)).toBeLessThan(topOpacity(5));
    expect(topOpacity(50)).toBeCloseTo(0.78);
    const m = [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1];
    multiply4(m, invert4(m)).forEach((v, i) => expect(v).toBeCloseTo(i % 5 === 0 ? 1 : 0));
  });
});
