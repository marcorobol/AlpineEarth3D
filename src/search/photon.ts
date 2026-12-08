import { SEARCH } from '../config/sources';

/** Risultato di ricerca pronto per l'interfaccia e per il volo della camera. */
export interface SearchResult {
  name: string;
  /** Riga secondaria: tipo e territorio (es. "Cima, Provincia di Trento"). */
  detail: string;
  center: [number, number];
  zoom: number;
  /** Vista scelta: solo per i luoghi del prototipo riaperti dalla cronologia. */
  pitch?: number;
  bearing?: number;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    osm_key?: string;
    osm_value?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

export const TYPE_LABEL: Record<string, string> = {
  peak: 'Cima',
  saddle: 'Passo',
  mountain_pass: 'Passo',
  ridge: 'Cresta',
  glacier: 'Ghiacciaio',
  valley: 'Valle',
  water: 'Acqua',
  lake: 'Lago',
  river: 'Fiume',
  stream: 'Torrente',
  city: 'Città',
  town: 'Paese',
  village: 'Paese',
  hamlet: 'Frazione',
  suburb: 'Quartiere',
  locality: 'Località',
  isolated_dwelling: 'Località',
  alpine_hut: 'Rifugio',
  wilderness_hut: 'Bivacco',
  hotel: 'Albergo',
  aerialway: 'Impianto',
  station: 'Stazione',
};

/** Zoom di arrivo per tipo: i luoghi grandi da più lontano. */
export const ZOOM: Record<string, number> = {
  city: 12.5,
  town: 13.5,
  village: 14.5,
  hamlet: 15.5,
  suburb: 15,
  peak: 14,
  ridge: 13.5,
  glacier: 13.5,
  valley: 12.5,
  saddle: 14.5,
  mountain_pass: 14.5,
  lake: 14,
  alpine_hut: 15.5,
  wilderness_hut: 15.5,
};

export function toResult(f: PhotonFeature): SearchResult | null {
  const p = f.properties;
  if (!p.name) return null;
  const type = TYPE_LABEL[p.osm_value ?? ''] ?? (p.osm_key === 'highway' ? 'Strada' : 'Luogo');
  const where = [p.city !== p.name ? p.city : undefined, p.county, p.country !== 'Italia' && p.country !== 'Italy' ? p.country : undefined]
    .filter(Boolean)
    .join(', ');
  return {
    name: p.name,
    detail: where ? `${type}, ${where}` : type,
    center: f.geometry.coordinates,
    zoom: ZOOM[p.osm_value ?? ''] ?? 16,
  };
}

/** Oltre questo tempo la ricerca Photon è considerata non disponibile (ripiego: Nominatim con Invio). */
export const PHOTON_TIMEOUT_MS = 6000;

/**
 * Ricerca con suggerimenti mentre si scrive (Photon, dati OpenStreetMap), in tutto il mondo con
 * priorità ai luoghi vicini alla vista: verificato 2026-12-06, "san martino" vista Dolomiti →
 * San Martino di Castrozza, San Martino in Badia, Pale di San Martino. `signal` annulla la richiesta superata.
 */
export async function searchPlaces(q: string, near: [number, number], signal: AbortSignal): Promise<SearchResult[]> {
  // Tempo massimo: il servizio pubblico a volte non risponde affatto (2026-12-08, richieste ferme senza risposta).
  signal = AbortSignal.any([signal, AbortSignal.timeout(PHOTON_TIMEOUT_MS)]);
  const url =
    `${SEARCH.endpoint}?q=${encodeURIComponent(q)}&limit=${SEARCH.limit}` +
    `&lon=${near[0].toFixed(4)}&lat=${near[1].toFixed(4)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  for (const f of data.features ?? []) {
    const r = toResult(f);
    // Stesso nome nello stesso punto (es. cima e rifugio omonimi): tieni il primo.
    const key = `${r?.name}|${r?.center.map((v) => v.toFixed(3)).join(',')}`;
    if (r && !seen.has(key)) {
      seen.add(key);
      out.push(r);
    }
  }
  return out;
}
