/**
 * Stazioni meteo in quota: parti pure. Due fonti (SOURCES.md, 2026-12-30):
 * - Meteotrentino (CC BY 4.0), letto dal browser: elenco, e i dati di una stazione solo quando la si tocca (XML);
 * - il file delle stazioni di valanghe.report (tramite il Worker): Servizi valanghe di Bolzano e Tirolo e gestori che
 *   dichiarano CC BY 4.0, con l'ultima misura. Unità SMET: temperatura in K, vento in m/s, neve in m.
 */
export const METEOTRENTINO = 'https://dati.meteotrentino.it/service.asmx';
/** Misure più vecchie non si mostrano. */
export const MAX_AGE_MS = 24 * 60 * 60_000;

export interface Reading {
  /** ISO 8601. */
  time: string;
  /** Neve al suolo, cm. */
  snow?: number;
  /** Neve fresca nelle ultime 24 ore, cm. */
  newSnow?: number;
  temp?: number;
  /** km/h */
  wind?: number;
  gust?: number;
  /** Gradi da nord, da dove soffia. */
  dir?: number;
  /** Pioggia o neve fusa nelle ultime 24 ore, mm. */
  rain?: number;
}

export interface Station {
  id: string;
  name: string;
  lng: number;
  lat: number;
  altitude?: number;
  /** Chi la gestisce, da citare. */
  provider: string;
  /** Codice Meteotrentino: i dati si chiedono al tocco. */
  code?: string;
  reading?: Reading;
}

const PROVIDERS: Record<string, string> = {
  'LWD Bozen': 'Servizio Prevenzione Valanghe della Provincia Autonoma di Bolzano',
  'LWD Tirol': 'Servizio Valanghe del Land Tirolo',
};

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const round = (v: number, decimals = 0): number => Math.round(v * 10 ** decimals) / 10 ** decimals;
/** Neve in m → cm; i piccoli valori negativi dei sensori sono zero, gli altri errori si scartano. */
const snowCm = (v: unknown): number | undefined => (within(v, -0.05, 10) ? Math.max(0, round(v * 100)) : undefined);

interface LineaProps {
  name?: string;
  operator?: string;
  operatorLicense?: string;
  date?: string;
  HS?: number;
  HSD_24?: number;
  TA?: number;
  VW?: number;
  VW_MAX?: number;
  DW?: number;
}

/** Stazioni utilizzabili del file di valanghe.report, con una misura recente. Il Trentino si legge da Meteotrentino. */
export function parseLinea(geojson: unknown, now = Date.now()): Station[] {
  const features = (geojson as { features?: { id?: string; geometry?: { coordinates?: number[] }; properties?: LineaProps }[] }).features ?? [];
  return features.flatMap((f) => {
    const p = f.properties ?? {};
    const c = f.geometry?.coordinates;
    const free = p.operator !== 'Meteotrentino' && ((p.operator ?? '') in PROVIDERS || (p.operatorLicense ?? '').startsWith('CC BY 4'));
    if (!free || !c || !p.date || !(now - Date.parse(p.date) < MAX_AGE_MS)) return [];
    const reading: Reading = { time: p.date };
    const snow = snowCm(p.HS);
    const newSnow = snowCm(p.HSD_24);
    if (snow !== undefined) reading.snow = snow;
    if (newSnow !== undefined) reading.newSnow = newSnow;
    if (within(p.TA, 213, 323)) reading.temp = round(p.TA - 273.15, 1);
    if (within(p.VW, 0, 100)) reading.wind = round(p.VW * 3.6);
    if (within(p.VW_MAX, 0, 100)) reading.gust = round(p.VW_MAX * 3.6);
    if (within(p.DW, 0, 360)) reading.dir = round(p.DW);
    if (Object.keys(reading).length === 1) return [];
    return [{ id: String(f.id ?? p.name), name: p.name ?? 'Stazione', lng: c[0], lat: c[1], altitude: c[2], provider: PROVIDERS[p.operator ?? ''] ?? p.operator ?? '', reading }];
  });
}

const tag = (xml: string, name: string): string | undefined => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];
const number = (v: string | undefined): number | undefined => (v !== undefined && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Elenco di Meteotrentino: solo le stazioni ancora in funzione (senza data di fine). */
export function parseTrentinoList(xml: string): Station[] {
  return [...xml.matchAll(/<pointOfMeasureInfo>([\s\S]*?)<\/pointOfMeasureInfo>/g)].flatMap(([, x]) => {
    const [code, lat, lng] = [tag(x, 'code'), number(tag(x, 'latitude')), number(tag(x, 'longitude'))];
    if (!code || lat === undefined || lng === undefined || tag(x, 'enddate')?.trim()) return [];
    return [{ id: code, code, name: tag(x, 'name') ?? code, lat, lng, altitude: number(tag(x, 'elevation')), provider: 'Meteotrentino' }];
  });
}

/** Ultime misure di una stazione di Meteotrentino (serie di circa due giorni), o undefined se non ce ne sono. */
export function parseTrentinoLast(xml: string): Reading | undefined {
  const series = (name: string): { time: number; x: string }[] =>
    [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].flatMap(([, x]) => {
      // «2026-12-30T22:00:00+01»: l'offset senza minuti non è accettato da Date.
      const time = Date.parse((tag(x, 'date') ?? '').replace(/([+-]\d\d)$/, '$1:00'));
      return Number.isFinite(time) ? [{ time, x }] : [];
    });
  const last = (name: string) => series(name).at(-1);
  const temp = last('air_temperature');
  const snow = last('snow_depth');
  const wind = last('wind10m');
  const rain = series('precipitation');
  const newest = Math.max(...[temp, snow, wind, rain.at(-1)].map((s) => s?.time ?? -Infinity));
  if (!Number.isFinite(newest)) return undefined;
  const reading: Reading = { time: new Date(newest).toISOString() };
  const put = (key: Exclude<keyof Reading, 'time'>, v: number | undefined, k = 1, decimals = 0): void => {
    if (v !== undefined) reading[key] = round(v * k, decimals);
  };
  put('temp', number(temp && tag(temp.x, 'value')), 1, 1);
  put('snow', number(snow && tag(snow.x, 'value')));
  put('wind', number(wind && tag(wind.x, 'speed_value')), 3.6);
  put('gust', number(wind && tag(wind.x, 'windgust')), 3.6);
  put('dir', number(wind && tag(wind.x, 'direction_value')));
  const day = rain.filter((r) => r.time > newest - 24 * 60 * 60_000).flatMap((r) => number(tag(r.x, 'value')) ?? []);
  if (day.length) reading.rain = round(day.reduce((a, b) => a + b, 0), 1);
  return reading;
}

/** Scritta accanto al punto: la neve al suolo, altrimenti la temperatura. */
export function stationLabel(s: Station): string {
  if (s.reading?.snow) return `${s.reading.snow} cm`;
  return s.reading?.temp !== undefined ? `${Math.round(s.reading.temp)}°` : '';
}
