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
  const from = new Date(to.getTime() - days * 86_400_000);
  return {
    collections: ['sentinel-2-l2a'],
    intersects: { type: 'Point', coordinates: [lng, lat] },
    datetime: `${from.toISOString()}/${to.toISOString()}`,
    limit: 100,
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
  const res = await fetch(STAC_SEARCH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(stacSearchBody(lng, lat, to, days)),
  });
  if (!res.ok) throw new Error(`STAC CDSE ${res.status}`);
  return parseStacDates(await res.json());
}
