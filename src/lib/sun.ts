/**
 * Posizione del sole e orari di alba e tramonto: funzioni pure, senza dipendenze.
 * Formule approssimate NOAA (declinazione ed equazione del tempo dal giorno dell'anno): l'errore è di circa
 * 0,1° in altezza, più che sufficiente per le ombre di una mappa. Nessuna correzione per la rifrazione a parte
 * quella standard dell'alba (−0,833°).
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Altezza del centro del sole all'alba e al tramonto: raggio solare (0,266°) più rifrazione standard (0,567°). */
export const SUNRISE_ALTITUDE_DEG = -0.833;

/** Fuso usato per l'ora civile dell'interfaccia: priorità Trentino-Alto Adige, con l'ora legale. */
export const SUN_TIME_ZONE = 'Europe/Rome';

export interface SunPosition {
  /** Gradi da nord in senso orario (0 = nord, 90 = est, 180 = sud). */
  azimuth: number;
  /** Gradi sopra l'orizzonte (negativo = sotto). */
  altitude: number;
}

const dayOfYear = (d: Date): number => {
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  return Math.floor((d.getTime() - start) / 86400000);
};

/** Posizione del sole nell'istante `date` (UTC) al punto `lat`, `lng` (gradi). */
export function sunPosition(date: Date, lat: number, lng: number): SunPosition {
  const minutesUtc = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear(date) - 1 + (date.getUTCHours() - 12) / 24);
  const eqTime =
    229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  // Tempo solare vero (minuti) e angolo orario (0 a mezzogiorno solare, positivo nel pomeriggio).
  const trueSolar = (minutesUtc + eqTime + 4 * lng + 1440) % 1440;
  const hourAngle = (trueSolar / 4 - 180) * RAD;
  const latR = lat * RAD;
  const cosZenith = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(hourAngle);
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  const altitude = 90 - zenith * DEG;
  // Azimut da nord, orario: dal sin e cos della direzione (stabile anche allo zenit e ai poli).
  const y = -Math.sin(hourAngle) * Math.cos(decl);
  const x = Math.cos(latR) * Math.sin(decl) - Math.sin(latR) * Math.cos(decl) * Math.cos(hourAngle);
  const azimuth = (Math.atan2(y, x) * DEG + 360) % 360;
  return { azimuth, altitude };
}

/** Giorno civile `YYYY-MM-DD` e minuti dalla mezzanotte locale (fuso `SUN_TIME_ZONE`) → istante UTC. */
export function civilToDate(day: string, minutes: number, timeZone = SUN_TIME_ZONE): Date {
  const [y, m, d] = day.split('-').map(Number);
  // Prima l'istante come se l'ora locale fosse UTC, poi si toglie lo scarto del fuso in quell'istante (due passi: ora legale).
  const naive = Date.UTC(y, m - 1, d, 0, minutes);
  let guess = naive - zoneOffsetMinutes(new Date(naive), timeZone) * 60000;
  guess = naive - zoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  return new Date(guess);
}

/** Formattatori per fuso, creati una volta sola (crearli costa molto più che usarli). */
const formatters = new Map<string, Intl.DateTimeFormat>();
const formatter = (timeZone: string): Intl.DateTimeFormat => {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    formatters.set(timeZone, f);
  }
  return f;
};

/** Scarto (minuti) dell'ora locale di `timeZone` rispetto a UTC nell'istante `at`. */
export function zoneOffsetMinutes(at: Date, timeZone = SUN_TIME_ZONE): number {
  const parts = formatter(timeZone).formatToParts(at);
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** Oggi (`YYYY-MM-DD`) nel fuso dell'interfaccia. */
export function todayCivil(now = new Date(), timeZone = SUN_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Minuti dalla mezzanotte locale dell'istante `at`. */
export function civilMinutes(at: Date, timeZone = SUN_TIME_ZONE): number {
  const parts = formatter(timeZone).formatToParts(at);
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value);
  return get('hour') * 60 + get('minute');
}

export interface SunTimes {
  /** Minuti dalla mezzanotte locale; null se il sole non sorge o non tramonta quel giorno. */
  sunrise: number | null;
  sunset: number | null;
  /** Minuti locali del mezzogiorno solare (sole più alto). */
  noon: number;
}

/**
 * Alba, tramonto e mezzogiorno solare del giorno civile `day` al punto: ricerca a passo di un minuto sull'altezza
 * (1440 valutazioni: trascurabile) e non una formula chiusa, per non sbagliare alle latitudini estreme.
 */
export function sunTimes(day: string, lat: number, lng: number, timeZone = SUN_TIME_ZONE): SunTimes {
  let sunrise: number | null = null;
  let sunset: number | null = null;
  let best = -Infinity;
  let noon = 720;
  let prev = sunPosition(civilToDate(day, 0, timeZone), lat, lng).altitude;
  for (let min = 1; min <= 1440; min++) {
    const alt = sunPosition(civilToDate(day, min, timeZone), lat, lng).altitude;
    if (prev < SUNRISE_ALTITUDE_DEG && alt >= SUNRISE_ALTITUDE_DEG && sunrise === null) sunrise = min;
    if (prev >= SUNRISE_ALTITUDE_DEG && alt < SUNRISE_ALTITUDE_DEG) sunset = min;
    if (alt > best) {
      best = alt;
      noon = min;
    }
    prev = alt;
  }
  return { sunrise, sunset, noon };
}
