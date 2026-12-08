/**
 * Nomi di sport scritti nei file e in activities.csv → sport_type di Strava (usati per colori e legenda,
 * src/strava/activities.ts). Fonti diverse: "Mountain Bike Ride" (csv, inglese), "mountain_biking" (GPX Garmin),
 * "Biking" (TCX), "cycling" (GPX Strava). Le voci italiane sono un'ipotesi per archivi in lingua italiana.
 */
import { CATEGORIES } from '../strava/activities';

const key = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');

const KNOWN = new Map(CATEGORIES.flatMap((c) => c.sports).map((s) => [key(s), s]));

const ALIASES: Record<string, string> = {
  // inglese e formati dei dispositivi
  cycling: 'Ride',
  biking: 'Ride',
  bike: 'Ride',
  roadbiking: 'Ride',
  roadcycling: 'Ride',
  road: 'Ride',
  mountainbiking: 'MountainBikeRide',
  mountainbike: 'MountainBikeRide',
  mtb: 'MountainBikeRide',
  mountain: 'MountainBikeRide',
  gravelcycling: 'GravelRide',
  gravel: 'GravelRide',
  ebike: 'EBikeRide',
  ebiking: 'EBikeRide',
  emtb: 'EMountainBikeRide',
  emountainbike: 'EMountainBikeRide',
  running: 'Run',
  trailrunning: 'TrailRun',
  walking: 'Walk',
  hiking: 'Hike',
  mountaineering: 'Hike',
  alpineskiing: 'AlpineSki',
  skiing: 'AlpineSki',
  downhillskiing: 'AlpineSki',
  backcountryskiing: 'BackcountrySki',
  skitouring: 'BackcountrySki',
  crosscountryskiing: 'NordicSki',
  snowboarding: 'Snowboard',
  snowshoeing: 'Snowshoe',
  swimming: 'Swim',
  rockclimb: 'RockClimbing',
  climbing: 'RockClimbing',
  kayak: 'Kayaking',
  // italiano (ipotesi)
  escursionismo: 'Hike',
  escursione: 'Hike',
  camminata: 'Walk',
  passeggiata: 'Walk',
  corsa: 'Run',
  corsasusentiero: 'TrailRun',
  trail: 'TrailRun',
  giroinbici: 'Ride',
  pedalata: 'Ride',
  ciclismo: 'Ride',
  giroinmountainbike: 'MountainBikeRide',
  giroinebike: 'EBikeRide',
  scialpinismo: 'BackcountrySki',
  scialpino: 'AlpineSki',
  scidifondo: 'NordicSki',
  ciaspolata: 'Snowshoe',
  ciaspole: 'Snowshoe',
  nuoto: 'Swim',
  arrampicata: 'RockClimbing',
};

/** Nome Strava dello sport, o il testo originale se sconosciuto (finisce nella categoria "Altro"). */
export function normalizeSport(raw: string | undefined): string {
  if (!raw) return 'Workout';
  const k = key(raw);
  return KNOWN.get(k) ?? ALIASES[k] ?? raw.trim();
}
