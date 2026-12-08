/**
 * GPX 1.0/1.1 e TCX (Garmin Training Center) letti con espressioni regolari invece di DOMParser: DOMParser non
 * esiste nei Web Worker, e i file TCX dell'archivio Strava possono iniziare con spazi prima di `<?xml`, che un
 * parser XML rigoroso rifiuta (segnalato da utenti, ipotesi non verificata su un archivio reale). Si leggono
 * solo i campi che servono; prefissi di namespace (es. `gpx:trkpt`) ammessi.
 */
import { validLngLat, type RawTrack, type TrackPoint } from './track';

const NS = '(?:[\\w.-]+:)?';

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/** Testo del primo elemento `tag` in `s` (senza attributi complessi), o undefined. */
const TAG_RE = new Map<string, RegExp>();
function textOf(s: string, tag: string): string | undefined {
  let re = TAG_RE.get(tag);
  if (!re) TAG_RE.set(tag, (re = new RegExp(`<${NS}${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${NS}${tag}\\s*>`)));
  const m = re.exec(s);
  if (!m) return undefined;
  // Numeri e date (la quasi totalità delle chiamate) non hanno entità da decodificare.
  return m[1].includes('&') || m[1].includes('<') ? decodeEntities(m[1]) : m[1].trim();
}

const num = (s: string | undefined): number => (s === undefined || s.trim() === '' ? NaN : Number(s));
const time = (s: string | undefined): number => (s ? Date.parse(s.trim()) : NaN);

export function parseGpx(xml: string): RawTrack {
  const points: TrackPoint[] = [];
  for (const tag of ['trkpt', 'rtept']) {
    const re = new RegExp(`<${NS}${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${NS}${tag}\\s*>)`, 'g');
    for (let m = re.exec(xml); m; m = re.exec(xml)) {
      const attrs = m[1];
      const lat = num(/\blat\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1]);
      const lng = num(/\blon\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1]);
      if (!validLngLat(lng, lat)) continue;
      const body = m[2] ?? '';
      points.push([lng, lat, num(textOf(body, 'ele')), time(textOf(body, 'time'))]);
    }
    if (points.length) break; // tracce registrate prima dei percorsi pianificati
  }
  // Nome e tipo della traccia: tra <trk> e il primo <trkseg> (i punti possono avere un proprio <name>).
  const trk = new RegExp(`<${NS}trk\\b[^>]*>([\\s\\S]*?)(?:<${NS}trkseg\\b|</${NS}trk\\s*>)`).exec(xml)?.[1] ?? '';
  const meta = new RegExp(`<${NS}metadata\\b[^>]*>([\\s\\S]*?)</${NS}metadata\\s*>`).exec(xml)?.[1] ?? '';
  return { points, name: textOf(trk, 'name') || textOf(meta, 'name') || undefined, sport: textOf(trk, 'type') || undefined };
}

export function parseTcx(xml: string): RawTrack {
  const points: TrackPoint[] = [];
  const re = new RegExp(`<${NS}Trackpoint\\b[^>]*>([\\s\\S]*?)</${NS}Trackpoint\\s*>`, 'g');
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const body = m[1];
    const lat = num(textOf(body, 'LatitudeDegrees'));
    const lng = num(textOf(body, 'LongitudeDegrees'));
    if (!validLngLat(lng, lat)) continue;
    points.push([lng, lat, num(textOf(body, 'AltitudeMeters')), time(textOf(body, 'Time'))]);
  }
  const sport = new RegExp(`<${NS}Activity\\b[^>]*\\bSport\\s*=\\s*["']([^"']*)["']`).exec(xml)?.[1];
  // I percorsi (Course) hanno un <Name>; le attività no (il <Name> di <Creator> è il dispositivo).
  const course = new RegExp(`<${NS}Course\\b[^>]*>([\\s\\S]*?)<${NS}(?:Lap|Track)\\b`).exec(xml)?.[1];
  const name = course ? textOf(course, 'Name') : undefined;
  return { points, name: name || undefined, sport: sport || undefined };
}
