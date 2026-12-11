import type { Season } from '../config/sources';
import { S2_RENDER_VERSION } from '../../worker/s2Version';

/** Catalogo STAC pubblico del CDSE (verificato 2026-12-06: nessuna credenziale, CORS `*`). */
export const STAC_SEARCH = 'https://catalogue.dataspace.copernicus.eu/stac/search';

export interface S2Date {
  /** AAAA-MM-GG (UTC). */
  date: string;
  /** Copertura nuvolosa della scena (granulo 110 km) che contiene il punto, %. Non è quella locale. */
  cloud: number;
}

export const s2TileTemplate = (workerBase: string, date: string): string => `${workerBase}/s2/${date}/{z}/{x}/{y}.png?v=${S2_RENDER_VERSION}`;

export function seasonForDate(date: string): Season {
  const m = Number(date.slice(5, 7));
  if (m === 12 || m <= 2) return 'inverno';
  if (m <= 5) return 'primavera';
  return 'estate-autunno';
}

export const fmtDate = (date: string): string =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function stacSearchBody(lng: number, lat: number, to: Date, days: number): unknown {
  return stacRangeBody(lng, lat, new Date(to.getTime() - days * 86_400_000), to);
}

/** Ricerca tra due istanti; solo data e nubi nella risposta (estensione "fields": 9 KB per 100 scene invece di ~1 MB). */
export function stacRangeBody(lng: number, lat: number, from: Date, to: Date): unknown {
  return {
    collections: ['sentinel-2-l2a'],
    intersects: { type: 'Point', coordinates: [lng, lat] },
    datetime: `${from.toISOString()}/${to.toISOString()}`,
    limit: 100,
    fields: { include: ['properties.datetime', 'properties.eo:cloud_cover'], exclude: ['assets', 'geometry', 'links', 'bbox'] },
  };
}

interface StacItem {
  properties: { datetime: string; 'eo:cloud_cover'?: number };
}

/**
 * Una voce per giorno, dalla più recente. Se più scene coprono il punto nello stesso
 * giorno vale la meno nuvolosa (il Worker usa mosaickingOrder "leastCC").
 */
export function parseStacDates(json: { features?: StacItem[] }): S2Date[] {
  const byDay = new Map<string, number>();
  for (const f of json.features ?? []) {
    const day = f.properties.datetime.slice(0, 10);
    const cc = f.properties['eo:cloud_cover'] ?? 100;
    byDay.set(day, Math.min(cc, byDay.get(day) ?? Infinity));
  }
  return [...byDay].map(([date, cloud]) => ({ date, cloud })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** La data più recente con poche nubi; altrimenti la più recente in assoluto. */
export function pickDefaultDate(dates: S2Date[], maxCloud = 20): S2Date | undefined {
  return dates.find((d) => d.cloud <= maxCloud) ?? dates[0];
}

export async function searchS2Dates(lng: number, lat: number, days = 90, to = new Date()): Promise<S2Date[]> {
  return searchS2Range(lng, lat, new Date(to.getTime() - days * 86_400_000), to);
}

interface StacPage {
  features?: StacItem[];
  links?: { rel: string; href: string; method?: string; body?: unknown }[];
}

/**
 * Passaggi tra due istanti, seguendo le pagine del catalogo (link "next" in POST, misurato 2026-12-11 alla Sella:
 * circa 110 scene in un anno, cioè due pagine da 100). Al più `maxPages` pagine.
 */
export async function searchS2Range(lng: number, lat: number, from: Date, to: Date, fetchFn: typeof fetch = fetch, maxPages = 5): Promise<S2Date[]> {
  const features: StacItem[] = [];
  let req: { href: string; body: unknown } | null = { href: STAC_SEARCH, body: stacRangeBody(lng, lat, from, to) };
  for (let page = 0; req && page < maxPages; page++) {
    const res = await fetchFn(req.href, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req.body) });
    if (!res.ok) throw new Error(`STAC CDSE ${res.status}`);
    const json = (await res.json()) as StacPage;
    features.push(...(json.features ?? []));
    const next = json.links?.find((l) => l.rel === 'next' && (l.method ?? 'POST') === 'POST' && l.body);
    req = next ? { href: next.href, body: next.body } : null;
  }
  return parseStacDates({ features });
}

/** I `n` mesi completi prima di `now` (UTC): dal primo giorno del mese di inizio al primo del mese corrente. */
export function lastFullMonths(now: Date, n = 12): { from: Date; to: Date } {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1));
  return { from, to };
}

export interface MonthBest {
  /** AAAA-MM. */
  month: string;
  /** Giorno con meno nubi del mese (a parità, il più recente); null se nessun passaggio. */
  best: S2Date | null;
}

/** Il giorno migliore di ogni mese da `from` per `n` mesi, in ordine di calendario. */
export function bestPerMonth(dates: S2Date[], from: Date, n = 12): MonthBest[] {
  const out: MonthBest[] = [];
  for (let i = 0; i < n; i++) {
    const m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
    let best: S2Date | null = null;
    for (const d of dates) {
      if (d.date.slice(0, 7) !== m) continue;
      if (!best || d.cloud < best.cloud || (d.cloud === best.cloud && d.date > best.date)) best = d;
    }
    out.push({ month: m, best });
  }
  return out;
}

export const fmtMonth = (month: string): string =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('it-IT', { month: 'short', year: 'numeric', timeZone: 'UTC' });
