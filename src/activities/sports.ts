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
  // «Sci Back-country» trovato in un file dell'utente (2026-12-30).
  scibackcountry: 'BackcountrySki',
  backcountry: 'BackcountrySki',
  // Sci fuori pista (richiesta dell'utente, 2026-12-14): finivano in "Altro". "Sci fuoripista" è il nome italiano
  // di BackcountrySki; gli altri sono varianti di app e archivi.
  scifuoripista: 'BackcountrySki',
  fuoripista: 'BackcountrySki',
  freeride: 'BackcountrySki',
  freerideski: 'BackcountrySki',
  offpiste: 'BackcountrySki',
  offpisteskiing: 'BackcountrySki',
  skimountaineering: 'BackcountrySki',
  skimo: 'BackcountrySki',
  sciescursionismo: 'BackcountrySki',
  sci: 'AlpineSki',
  ski: 'AlpineSki',
  sciare: 'AlpineSki',
  scidiscesa: 'AlpineSki',
  scialpino: 'AlpineSki',
  scidifondo: 'NordicSki',
  ciaspolata: 'Snowshoe',
  ciaspole: 'Snowshoe',
  nuoto: 'Swim',
  nuotata: 'Swim',
  racchettedaneve: 'Snowshoe',
  arrampicatasuroccia: 'RockClimbing',
  arrampicata: 'RockClimbing',
};

/** Nome Strava dello sport, o il testo originale se sconosciuto (finisce nella categoria "Altro"). */
export function normalizeSport(raw: string | undefined): string {
  if (!raw) return 'Workout';
  const k = key(raw);
  return KNOWN.get(k) ?? ALIASES[k] ?? raw.trim();
}

/** Sport proposti nella scheda di un'attività importata: nome Strava e come si chiama qui. */
export const SPORT_CHOICES: [string, string][] = [
  ['Hike', 'Escursionismo'],
  ['Walk', 'Camminata'],
  ['Run', 'Corsa'],
  ['TrailRun', 'Trail'],
  ['MountainBikeRide', 'Mountain bike'],
  ['GravelRide', 'Gravel'],
  ['Ride', 'Bici da strada'],
  ['EBikeRide', 'E-bike'],
  ['BackcountrySki', 'Scialpinismo e fuoripista'],
  ['AlpineSki', 'Sci da discesa'],
  ['NordicSki', 'Sci di fondo'],
  ['Snowshoe', 'Ciaspole'],
  ['Snowboard', 'Snowboard'],
  ['RockClimbing', 'Arrampicata'],
  ['Swim', 'Nuoto'],
  ['Kayaking', 'Kayak'],
  ['Workout', 'Altro'],
];
