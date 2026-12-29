import { describe, expect, it } from 'vitest';
import { arrowGrid, arrowLines, contains, modelsAt, padded, runFile, runsOfDay, stepsByDay, wrapLng } from '../src/weather/maps';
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

  it('da ieri: le ore passate dalla corsa precedente, le future dall’ultima', () => {
    const now = new Date('2026-12-25T11:30').getTime();
    const reference = new Date('2026-12-25T06:00');
    const latest = { reference_time: reference.toISOString(), valid_times: ['2026-12-25T06:00', '2026-12-25T07:00', '2026-12-26T00:00'].map((t) => new Date(t).toISOString()) };
    const runs = ['2026-12-23T12:00', '2026-12-24T12:00', '2026-12-25T06:00'].map((t) => new Date(t));
    const days = stepsByDay('m', latest, runs, now);
    expect(days.map((d) => d.date)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
    expect(days[0].steps).toHaveLength(24);
    // All'ora della corsa si usa quella prima (la corsa non ha la pioggia del proprio istante).
    const at06 = days[1].steps.find((s) => s.time.getTime() === reference.getTime())!;
    expect(at06.base).toBe(runFile('m', runs[1], reference));
    expect(days[1].steps.at(-1)!.base).toContain('latest.json?time_step=valid_times_1');
  });

  it('percorso del file di una corsa ed elenco delle corse', async () => {
    expect(runFile('m', new Date('2026-12-24T12:00Z'), new Date('2026-12-24T13:00Z'))).toContain('/m/2026/12/24/1200Z/2026-12-24T1300.om');
    const fetchFn = (async () => new Response('<Prefix>data_spatial/m/2026/12/24/0000Z/</Prefix><Prefix>data_spatial/m/2026/12/24/1200Z/</Prefix>')) as typeof fetch;
    expect((await runsOfDay('m', new Date('2026-12-24T05:00Z'), fetchFn)).map((d) => d.toISOString())).toEqual(['2026-12-24T00:00:00.000Z', '2026-12-24T12:00:00.000Z']);
  });

  it('freccia lunga in proporzione alla velocità e rivolta dove va il vento', () => {
    // Vento da ovest (270°): va verso est.
    const [shaft] = arrowLines(11, 46, 50, 270, 1000);
    expect(shaft[1][0]).toBeGreaterThan(shaft[0][0]);
    expect(shaft[1][1]).toBeCloseTo(shaft[0][1], 6);
    const len = (l: [number, number][]): number => (l[1][0] - l[0][0]) * 111_320 * Math.cos((46 * Math.PI) / 180);
    expect(len(shaft)).toBeCloseTo(1325, 0);
    expect(len(arrowLines(11, 46, 200, 270, 1000)[0])).toBeCloseTo(2300, 0);
    expect(len(arrowLines(11, 46, 0, 270, 1000)[0])).toBeCloseTo(350, 0);
  });
});

describe('zona dei dati', () => {
  it('allarga la vista e resta nel mondo', () => {
    expect(padded([10, 45, 12, 47])).toEqual([9.6, 44.6, 12.4, 47.4]);
    expect(padded([-200, -89, 10, 89], 0)).toEqual([-180, -85, 10, 85]);
    expect(contains(padded([10, 45, 12, 47]), [10.2, 45.2, 12.2, 47])).toBe(true);
    expect(contains([10, 45, 12, 47], [9, 45, 12, 47])).toBe(false);
  });
});

describe('reticolo delle frecce', () => {
  it('passo costante sullo schermo anche da lontano, senza doppioni oltre un giro', () => {
    const points = arrowGrid({ lng: 10, lat: 45 }, 1, 32, 17);
    const lats = points.map((p) => p.at[1]);
    expect(Math.max(...lats)).toBeLessThan(85.06);
    // In metri il passo si stringe verso i poli, quanto serve perché sullo schermo resti uguale.
    const high = points.find((p) => p.at[1] > 70)!;
    const mid = points.find((p) => Math.abs(p.at[1]) < 5)!;
    expect(high.spacingM / mid.spacingM).toBeCloseTo(Math.cos((high.at[1] * Math.PI) / 180) / Math.cos((mid.at[1] * Math.PI) / 180), 6);
    const lngs = points.filter((p) => p.at[1] === mid.at[1]).map((p) => p.at[0]);
    expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThanOrEqual(360);
    expect(wrapLng(190)).toBe(-170);
  });
});
