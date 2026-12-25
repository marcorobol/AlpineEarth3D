import { describe, expect, it } from 'vitest';
import { arrowLines, daysOf, modelsAt } from '../src/weather/maps';
import { byDay, forecastUrl, parseForecast, POINT_VARS, rateLimit, weatherSymbol } from '../src/weather/openMeteo';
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

describe('mappe meteo', () => {
  it('modelli secondo la zona: Alpi, Lyngen, altrove', () => {
    expect(modelsAt(11.1, 46.1)[0].id).toBe('italia_meteo_arpae_icon_2i');
    expect(modelsAt(20.2, 69.6).map((m) => m.id)).toEqual(['metno_nordic_pp', 'ecmwf_ifs']);
    expect(modelsAt(-119.5, 37.7).map((m) => m.id)).toEqual(['ecmwf_ifs']);
  });

  it('limite superato: si aspetta secondo il tipo', () => {
    const now = Date.UTC(2026, 11, 24, 10, 30);
    expect(rateLimit('Daily API request limit exceeded.', now).until).toBe(Date.UTC(2026, 11, 25));
    expect(rateLimit('Hourly API request limit exceeded.', now).until).toBe(Date.UTC(2026, 11, 24, 11));
    expect(rateLimit('Minutely API request limit exceeded.', now).until).toBe(now + 65_000);
  });

  it('istanti per giorno, senza quelli passati', () => {
    const t = ['2026-12-25T06:00', '2026-12-25T11:00', '2026-12-25T12:00', '2026-12-26T00:00'];
    const days = daysOf(t, new Date('2026-12-25T11:30').getTime());
    expect(days.map((d) => d.date)).toEqual(['2026-12-25', '2026-12-26']);
    expect(days[0].steps.map((s) => s.index)).toEqual([1, 2]);
  });

  it('freccia lunga in proporzione alla velocità e rivolta dove va il vento', () => {
    // Vento da ovest (270°): va verso est.
    const [shaft] = arrowLines(11, 46, 50, 270, 1000);
    expect(shaft[1][0]).toBeGreaterThan(shaft[0][0]);
    expect(shaft[1][1]).toBeCloseTo(shaft[0][1], 6);
    const len = (l: [number, number][]): number => (l[1][0] - l[0][0]) * 111_320 * Math.cos((46 * Math.PI) / 180);
    expect(len(shaft)).toBeCloseTo(1000, 0);
    expect(len(arrowLines(11, 46, 200, 270, 1000)[0])).toBeCloseTo(2000, 0);
  });
});
