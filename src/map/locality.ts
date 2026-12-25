/** Luogo con nome vicino al centro della vista (da tessere vettoriali o da una ricerca). */
export interface NamedPoint {
  name: string;
  /** Classe OpenMapTiles: city, town, village, hamlet, suburb, …, peak, saddle. */
  kind: string;
  lng: number;
  lat: number;
  /** Quota dichiarata (cime e passi), m. */
  ele?: number;
}

export interface Locality {
  name: string;
  meta: string;
}

/** Raggio (km) entro cui si è "a" un luogo, per classe: più grande il centro, più ampio il raggio. */
const RADIUS_KM: Record<string, number> = {
  city: 5,
  town: 2.5,
  village: 1.4,
  suburb: 1,
  hamlet: 0.7,
  neighbourhood: 0.6,
  isolated_dwelling: 0.3,
  locality: 0.5,
  peak: 0.6,
  volcano: 0.6,
  saddle: 0.5,
};

const KIND_LABEL: Record<string, string> = {
  city: 'Città',
  town: 'Paese',
  village: 'Paese',
  suburb: 'Quartiere',
  hamlet: 'Frazione',
  neighbourhood: 'Quartiere',
  isolated_dwelling: 'Località',
  locality: 'Località',
  peak: 'Cima',
  volcano: 'Cima',
  saddle: 'Passo',
};

/** Distanza approssimata (km) su piccola scala, sufficiente per scegliere il luogo più vicino. */
export function distanceKm(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const kx = 111.32 * Math.cos((((aLat + bLat) / 2) * Math.PI) / 180);
  return Math.hypot((bLng - aLng) * kx, (bLat - aLat) * 110.57);
}

function describe(p: NamedPoint): string {
  const label = KIND_LABEL[p.kind] ?? 'Luogo';
  return p.ele !== undefined ? `${label}, ${Math.round(p.ele).toLocaleString('it-IT')} m` : label;
}

/**
 * Località da mostrare per il centro della vista:
 * 1. il luogo nel cui raggio si trova il centro (a parità, il più vicino in proporzione al raggio);
 * 2. altrimenti il luogo con nome più vicino entro `maxKm`, senza la distanza (2026-12-12: "a 900 m" dal centro della
 *    vista non diceva nulla di utile; restano tipo e quota);
 * 3. altrimenti null (chi chiama usa un nome generico).
 */
export function pickLocality(lng: number, lat: number, points: NamedPoint[], maxKm = 6): Locality | null {
  let inside: { p: NamedPoint; score: number } | null = null;
  let nearest: { p: NamedPoint; d: number } | null = null;
  for (const p of points) {
    if (!p.name) continue;
    const d = distanceKm(lng, lat, p.lng, p.lat);
    const r = RADIUS_KM[p.kind] ?? 0.4;
    if (d <= r && (!inside || d / r < inside.score)) inside = { p, score: d / r };
    if (d <= maxKm && (!nearest || d < nearest.d)) nearest = { p, d };
  }
  if (inside) return { name: inside.p.name, meta: describe(inside.p) };
  if (nearest) return { name: nearest.p.name, meta: describe(nearest.p) };
  return null;
}

/** Oltre questa distanza un nome non dice dove si è. */
const NEAR_KM = 3;

/** Località di un punto: quella in cui si è, altrimenti il nome più vicino con la distanza; vuoto se non c'è nulla. */
export function describePlace(lng: number, lat: number, points: NamedPoint[]): string {
  // Solo se si è dentro il raggio del luogo (maxKm 0): il più vicino si scrive con la distanza.
  const here = pickLocality(lng, lat, points, 0);
  if (here) return here.name;
  let best: NamedPoint | null = null;
  let km = NEAR_KM;
  for (const p of points) {
    const d = distanceKm(lng, lat, p.lng, p.lat);
    if (d < km) [best, km] = [p, d];
  }
  return best ? `${best.name}, a ${km.toLocaleString('it-IT', { maximumFractionDigits: 1 })} km` : '';
}
