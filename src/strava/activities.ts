/**
 * Attività Strava → elementi GeoJSON per la mappa (funzioni pure, testate).
 *
 * Dall'elenco `GET /athlete/activities` (SummaryActivity) si tengono solo i campi mostrati e la polilinea
 * riassuntiva (`map.summary_polyline`): basta per tracce e mappa di calore senza chiedere i flussi GPS di ogni
 * attività (una richiesta in più per attività, con 100 letture ogni 15 minuti). Le attività senza percorso
 * (al chiuso, manuali) non si salvano.
 */
import { decodePolyline } from './polyline';

/**
 * Attività come salvata nel browser (dall'API Strava o importata da file, src/activities/): pochi campi,
 * polilinea ancora codificata (compatta).
 */
export interface ActivitySummary {
  id: number | string;
  /** Id dell'attività su strava.com, se noto: abilita il collegamento "View on Strava". */
  stravaId?: number;
  name: string;
  /** sport_type di Strava (es. "MountainBikeRide"), o `type` per le attività più vecchie. */
  sport: string;
  /** start_date_local: ora locale dell'attività, scritta da Strava con una "Z" che non indica UTC. */
  start: string;
  distanceM: number;
  gainM: number;
  movingS: number;
  polyline: string;
}

/** Attività dall'API Strava: l'id è quello di strava.com. */
export interface StravaActivity extends ActivitySummary {
  id: number;
}

export type SportCategory = 'escursione' | 'corsa' | 'mtb' | 'bici' | 'inverno' | 'arrampicata' | 'acqua' | 'altro';

/** Categorie con colore e nome, nell'ordine della legenda. Colori scelti per leggersi su ortofoto, prati e neve. */
export const CATEGORIES: { id: SportCategory; label: string; color: string; sports: string[] }[] = [
  { id: 'escursione', label: 'Escursionismo e camminata', color: '#ffd23f', sports: ['Hike', 'Walk', 'Wheelchair'] },
  { id: 'corsa', label: 'Corsa e trail', color: '#ff3b6b', sports: ['Run', 'TrailRun', 'VirtualRun'] },
  { id: 'mtb', label: 'Mountain bike e gravel', color: '#c264ff', sports: ['MountainBikeRide', 'EMountainBikeRide', 'GravelRide'] },
  { id: 'bici', label: 'Bici da strada', color: '#2f8bff', sports: ['Ride', 'EBikeRide', 'VirtualRide', 'Velomobile', 'Handcycle'] },
  {
    id: 'inverno',
    label: 'Sci, ciaspole e pattini',
    color: '#2de2e6',
    sports: ['AlpineSki', 'BackcountrySki', 'NordicSki', 'Snowboard', 'Snowshoe', 'IceSkate', 'RollerSki', 'InlineSkate'],
  },
  { id: 'arrampicata', label: 'Arrampicata', color: '#ff8c1a', sports: ['RockClimbing'] },
  {
    id: 'acqua',
    label: 'Sport d’acqua',
    color: '#6f7bff',
    sports: ['Swim', 'Kayaking', 'Canoeing', 'Rowing', 'StandUpPaddling', 'Surfing', 'Kitesurf', 'Windsurf', 'Sail', 'VirtualRow'],
  },
  { id: 'altro', label: 'Altro', color: '#f4f4f4', sports: [] },
];

const BY_SPORT = new Map(CATEGORIES.flatMap((c) => c.sports.map((s) => [s, c.id] as const)));

export function sportCategory(sport: string): SportCategory {
  return BY_SPORT.get(sport) ?? 'altro';
}

/** Riduce una SummaryActivity dell'API ai campi salvati; null se non ha percorso o non è riconoscibile. */
export function fromApi(raw: unknown): StravaActivity | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a.id !== 'number') return null;
  const poly = (a.map as { summary_polyline?: unknown } | undefined)?.summary_polyline;
  if (typeof poly !== 'string' || poly.length < 4) return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    id: a.id,
    name: typeof a.name === 'string' ? a.name : 'Attività',
    sport: typeof a.sport_type === 'string' ? a.sport_type : typeof a.type === 'string' ? a.type : 'Workout',
    start: typeof a.start_date_local === 'string' ? a.start_date_local : typeof a.start_date === 'string' ? a.start_date : '',
    distanceM: num(a.distance),
    gainM: num(a.total_elevation_gain),
    movingS: num(a.moving_time),
    polyline: poly,
  };
}

export interface TrackProps {
  id: number | string;
  stravaId?: number;
  name: string;
  sport: string;
  category: SportCategory;
  start: string;
  distanceM: number;
  gainM: number;
  movingS: number;
}

export type TrackFeature = GeoJSON.Feature<GeoJSON.LineString, TrackProps>;

export function toFeature(a: ActivitySummary): TrackFeature | null {
  const coords = decodePolyline(a.polyline);
  if (coords.length < 2) return null;
  const stravaId = a.stravaId ?? (typeof a.id === 'number' ? a.id : undefined);
  return {
    type: 'Feature',
    id: a.id,
    geometry: { type: 'LineString', coordinates: coords },
    properties: {
      id: a.id,
      ...(stravaId !== undefined ? { stravaId } : {}),
      name: a.name,
      sport: a.sport,
      category: sportCategory(a.sport),
      start: a.start,
      distanceM: a.distanceM,
      gainM: a.gainM,
      movingS: a.movingS,
    },
  };
}

export function toFeatureCollection(list: ActivitySummary[]): GeoJSON.FeatureCollection<GeoJSON.LineString, TrackProps> {
  return { type: 'FeatureCollection', features: list.map(toFeature).filter((f): f is TrackFeature => f !== null) };
}

/** Riquadro [O, S, E, N] di tutte le tracce, per inquadrarle; null se non ce ne sono. */
export function tracksBounds(fc: GeoJSON.FeatureCollection<GeoJSON.LineString>): [number, number, number, number] | null {
  let b: [number, number, number, number] | null = null;
  for (const f of fc.features)
    for (const [x, y] of f.geometry.coordinates) b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
  return b;
}

/** Numero di attività per categoria (solo quelle presenti), nell'ordine della legenda. */
export function categoryCounts(list: { sport: string }[]): { id: SportCategory; label: string; color: string; count: number }[] {
  const n = new Map<SportCategory, number>();
  for (const a of list) n.set(sportCategory(a.sport), (n.get(sportCategory(a.sport)) ?? 0) + 1);
  return CATEGORIES.filter((c) => n.has(c.id)).map((c) => ({ id: c.id, label: c.label, color: c.color, count: n.get(c.id)! }));
}

export const fmtActivity = {
  /** Data dell'ora locale dell'attività, senza conversioni di fuso (vedi `start`). */
  date: (start: string): string => {
    const d = new Date(start);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  },
  km: (m: number): string => `${(m / 1000).toLocaleString('it-IT', { maximumFractionDigits: m < 10_000 ? 1 : 0, minimumFractionDigits: m < 10_000 ? 1 : 0 })} km`,
  gain: (m: number): string => `${Math.round(m).toLocaleString('it-IT')} m D+`,
  duration: (s: number): string => {
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
  },
};

/** Le attività delle categorie scelte nella legenda; nessuna scelta = tutte. */
export function filterByCategory<T extends { sport: string }>(list: T[], only: ReadonlySet<SportCategory>): T[] {
  return only.size ? list.filter((a) => only.has(sportCategory(a.sport))) : list;
}
