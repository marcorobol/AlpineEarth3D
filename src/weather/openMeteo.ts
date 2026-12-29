/**
 * Previsioni Open-Meteo (uso non commerciale, CC BY 4.0, senza chiave: SOURCES.md). Modello: la scelta automatica, che
 * in Trentino copre tutti i 7 giorni con tutte le variabili (provato il 2026-12-23; MeteoSwiss e ItaliaMeteo si
 * fermano prima). Ogni richiesta ha al più 10 variabili e 7 giorni: per un punto vale una chiamata.
 */
export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
export const OPEN_METEO_ATTRIBUTION =
  '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)';

export const POINT_VARS = ['temperature_2m', 'precipitation', 'snowfall', 'cloud_cover', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'freezing_level_height', 'weather_code', 'precipitation_probability'] as const;

export interface Point {
  lat: number;
  lng: number;
  /** Quota del terreno (m), per la correzione statistica del modello. */
  elevation: number;
}

export interface Hourly {
  /** Ora locale del luogo, `AAAA-MM-GGTHH:MM`. */
  time: string[];
  values: Record<string, (number | null)[]>;
}

export function forecastUrl(points: Point[], vars: readonly string[], days: number, pastDays = 0): string {
  const list = (f: (p: Point) => number, digits: number): string => points.map((p) => f(p).toFixed(digits)).join(',');
  return `${OPEN_METEO_URL}?latitude=${list((p) => p.lat, 3)}&longitude=${list((p) => p.lng, 3)}&elevation=${list((p) => p.elevation, 0)}&hourly=${vars.join(',')}&forecast_days=${days}&timezone=auto${pastDays ? `&past_days=${pastDays}` : ''}`;
}

/** Risposta per uno o più punti (con più punti l'API restituisce una lista). Errore se la forma non è quella attesa. */
export function parseForecast(json: unknown): Hourly[] {
  const list = Array.isArray(json) ? json : [json];
  return list.map((x) => {
    const h = (x as { hourly?: Record<string, unknown> }).hourly;
    if (!h || !Array.isArray(h.time)) throw new Error('risposta meteo senza dati orari');
    const { time, ...rest } = h;
    return { time: time as string[], values: rest as Record<string, (number | null)[]> };
  });
}

let blockedUntil = 0;

/**
 * Quale limite è scattato, dal testo della risposta 429, e fino a quando aspettare (al minuto 65 s; all'ora e al giorno
 * fino alla successiva, in UTC). Testo non riconosciuto: si aspetta un minuto.
 */
export function rateLimit(reason: string, now: number): { until: number; text: string } {
  if (/dai?ly/i.test(reason)) return { until: (Math.floor(now / 86_400_000) + 1) * 86_400_000, text: 'limite giornaliero di Open-Meteo raggiunto, riprova domani' };
  if (/hour/i.test(reason)) return { until: (Math.floor(now / 3_600_000) + 1) * 3_600_000, text: 'limite orario di Open-Meteo raggiunto, riprova alla prossima ora' };
  return { until: now + 65_000, text: 'troppe richieste a Open-Meteo in un minuto, riprova tra poco' };
}

export async function fetchForecast(points: Point[], vars: readonly string[], days: number, pastDays = 0, signal?: AbortSignal, extra = ''): Promise<Hourly[]> {
  // Superato un limite non si insiste: nessuna richiesta finché non è passato.
  if (Date.now() < blockedUntil) throw new Error('limite di richieste Open-Meteo raggiunto, riprova più tardi');
  const res = await fetch(forecastUrl(points, vars, days, pastDays) + extra, { signal: signal ?? AbortSignal.timeout(20_000) });
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { reason?: string };
    const limit = rateLimit(body.reason ?? '', Date.now());
    blockedUntil = limit.until;
    throw new Error(limit.text);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseForecast(await res.json());
}

export interface Slot {
  /** `HH:MM` di inizio. */
  hour: string;
  temp: number | null;
  /** Somme sull'intervallo: mm e cm. */
  rain: number;
  snow: number;
  cloud: number | null;
  wind: number | null;
  windDir: number | null;
  gust: number | null;
  zero: number | null;
  code: number;
}

export interface Day {
  date: string;
  min: number | null;
  max: number | null;
  rain: number;
  snow: number;
  gust: number | null;
  code: number;
  slots: Slot[];
}

const nums = (a: (number | null)[]): number[] => a.filter((v): v is number => v !== null);
const sum = (a: (number | null)[]): number => nums(a).reduce((s, v) => s + v, 0);
const max = (a: (number | null)[]): number | null => (nums(a).length ? Math.max(...nums(a)) : null);
const min = (a: (number | null)[]): number | null => (nums(a).length ? Math.min(...nums(a)) : null);

/** Giorni con intervalli di `step` ore; il simbolo del giorno è il codice più "brutto" tra le 6 e le 20. */
export function byDay(h: Hourly, step = 3): Day[] {
  const col = (k: string, from: number, to: number): (number | null)[] => (h.values[k] ?? []).slice(from, to);
  const days: Day[] = [];
  for (let start = 0; start < h.time.length; ) {
    const date = h.time[start].slice(0, 10);
    let end = start;
    while (end < h.time.length && h.time[end].startsWith(date)) end++;
    const slots: Slot[] = [];
    for (let i = start; i < end; i += step) {
      const j = Math.min(i + step, end);
      slots.push({
        hour: h.time[i].slice(11, 16),
        temp: col('temperature_2m', i, i + 1)[0] ?? null,
        rain: sum(col('precipitation', i, j)),
        snow: sum(col('snowfall', i, j)),
        cloud: max(col('cloud_cover', i, j)),
        wind: max(col('wind_speed_10m', i, j)),
        windDir: col('wind_direction_10m', i, i + 1)[0] ?? null,
        gust: max(col('wind_gusts_10m', i, j)),
        zero: col('freezing_level_height', i, i + 1)[0] ?? null,
        code: max(col('weather_code', i, j)) ?? 0,
      });
    }
    days.push({
      date,
      min: min(col('temperature_2m', start, end)),
      max: max(col('temperature_2m', start, end)),
      rain: sum(col('precipitation', start, end)),
      snow: sum(col('snowfall', start, end)),
      gust: max(col('wind_gusts_10m', start, end)),
      code: max(col('weather_code', start + 6, Math.min(end, start + 21))) ?? 0,
      slots,
    });
    start = end;
  }
  return days;
}

/** Simbolo e descrizione dei codici meteo WMO usati da Open-Meteo. */
export function weatherSymbol(code: number): [string, string] {
  if (code >= 95) return ['⛈️', 'temporale'];
  if (code >= 85) return ['🌨️', 'rovesci di neve'];
  if (code >= 80) return ['🌦️', 'rovesci'];
  if (code >= 71) return ['❄️', 'neve'];
  if (code >= 51) return ['🌧️', 'pioggia'];
  if (code >= 45) return ['🌫️', 'nebbia'];
  if (code === 3) return ['☁️', 'coperto'];
  if (code === 2) return ['⛅', 'variabile'];
  return ['☀️', 'sereno'];
}

/** Variabili del punto sotto la croce, mostrate nella legenda. */
export const NOW_VARS = ['cloud_cover', 'precipitation', 'snowfall', 'wind_speed_10m', 'wind_direction_10m'] as const;

/** Nome del modello nell'API delle previsioni, dove è diverso da quello delle mappe. */
export const apiModel = (id: string): string => (id === 'metno_nordic_pp' ? 'metno_nordic' : id);

export interface PointNow {
  cloud: number | null;
  rain: number | null;
  snow: number | null;
  wind: number | null;
  windDir: number | null;
}

/** Valori all'istante `time` (serie richiesta con `timeformat=unixtime`); null se l'ora non c'è. */
export function pointAt(h: Hourly, time: Date): PointNow | null {
  const i = (h.time as unknown as number[]).indexOf(Math.round(time.getTime() / 1000));
  if (i < 0) return null;
  const v = (k: string): number | null => h.values[k]?.[i] ?? null;
  return { cloud: v('cloud_cover'), rain: v('precipitation'), snow: v('snowfall'), wind: v('wind_speed_10m'), windDir: v('wind_direction_10m') };
}
