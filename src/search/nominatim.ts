import { TYPE_LABEL, ZOOM, type SearchResult } from './photon';

/**
 * Ripiego quando Photon non risponde: Nominatim (OpenStreetMap Foundation), solo su richiesta esplicita (Invio),
 * mai mentre si scrive: la usage policy vieta l'autocompletamento e chiede al più una richiesta al secondo
 * (https://operations.osmfoundation.org/policies/nominatim/, verificata 2026-12-08). Priorità ai luoghi vicini alla
 * vista con un riquadro non vincolante di ±2°.
 */
export const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const MIN_INTERVAL_MS = 1100;
let last = 0;

interface NominatimPlace {
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  type?: string;
  category?: string;
  /** Tipo del luogo come lo usa l'indirizzo (es. `city` anche per il confine comunale). */
  addresstype?: string;
  address?: Record<string, string>;
}

export function nominatimUrl(q: string, near: [number, number], limit = 8): string {
  const [lon, lat] = near;
  const box = [lon - 2, lat + 2, lon + 2, lat - 2].map((v) => v.toFixed(3)).join(',');
  return `${NOMINATIM_ENDPOINT}?q=${encodeURIComponent(q)}&format=jsonv2&limit=${limit}&addressdetails=1&accept-language=it&viewbox=${box}&bounded=0`;
}

export function nominatimToResult(p: NominatimPlace): SearchResult | null {
  const name = p.name || p.display_name?.split(',')[0]?.trim();
  const lat = Number(p.lat);
  const lng = Number(p.lon);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const kind = TYPE_LABEL[p.type ?? ''] ? p.type : p.addresstype;
  const type = TYPE_LABEL[kind ?? ''] ?? (p.category === 'highway' ? 'Strada' : 'Luogo');
  const a = p.address ?? {};
  const town = a.city ?? a.town ?? a.village;
  const where = [town !== name ? town : undefined, a.county, a.country !== 'Italia' ? a.country : undefined].filter(Boolean).join(', ');
  return { name, detail: where ? `${type}, ${where}` : type, center: [lng, lat], zoom: ZOOM[kind ?? ''] ?? 16 };
}

export async function searchNominatim(q: string, near: [number, number], signal: AbortSignal): Promise<SearchResult[]> {
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const res = await fetch(nominatimUrl(q, near), { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as NominatimPlace[];
  // Stesso luogo come punto e come confine (es. Bastia città e comune): stesso nome entro ~12 km, tieni il primo
  // (misurato 2026-12-08: Bastia "town" e "municipality" a 8 km).
  const out: SearchResult[] = [];
  for (const r of data.map(nominatimToResult)) {
    if (r && !out.some((o) => o.name === r.name && Math.abs(o.center[0] - r.center[0]) < 0.15 && Math.abs(o.center[1] - r.center[1]) < 0.11)) out.push(r);
  }
  return out;
}
