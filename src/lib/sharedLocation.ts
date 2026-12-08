/**
 * Posizioni condivise da altre app (WhatsApp, Google Maps, Apple Maps, OpenStreetMap, Komoot…) verso l'app
 * installata: menu Condividi di Android (manifest `share_target`) o link `geo:` (manifest `protocol_handlers`,
 * solo Chrome desktop). Modulo puro, senza DOM né rete: estrae coordinate ed eventuale nome dal testo o dai
 * link ricevuti. I link brevi (maps.app.goo.gl) non contengono coordinate: si riconoscono con
 * `findShortLink` e si risolvono a parte tramite il Worker (`/link`).
 */

export interface SharedLocation {
  lat: number;
  lng: number;
  /** Nome del luogo, se il link o il testo ne portano uno. */
  label?: string;
  /** Zoom indicato dal link (scala Web Mercator), se presente. */
  zoom?: number;
}

/** Numero decimale con segno facoltativo (anche senza parte decimale). */
const NUM = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;
const PAIR = new RegExp(String.raw`^\s*(${NUM})\s*,\s*(${NUM})`);

/** Coordinate valide: finite, entro i limiti e diverse da 0,0 (valore usato da Android per "nessun punto"). */
export function validCoords(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

function loc(lat: number, lng: number, extra: Omit<SharedLocation, 'lat' | 'lng'> = {}): SharedLocation | null {
  if (!validCoords(lat, lng)) return null;
  const out: SharedLocation = { lat, lng };
  const label = cleanLabel(extra.label);
  if (label) out.label = label;
  if (extra.zoom !== undefined && Number.isFinite(extra.zoom) && extra.zoom >= 0 && extra.zoom <= 22) out.zoom = extra.zoom;
  return out;
}

/** Nome leggibile: spazi compressi, al più 80 caratteri; scarta i nomi che sono solo coordinate. */
export function cleanLabel(s: string | undefined | null): string | undefined {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  if (!t || PAIR.test(t) || !stripCoords(t).trim()) return undefined;
  return t.length > 80 ? `${t.slice(0, 79)}…` : t;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
}

/** "lat,lng" all'inizio di una stringa (dopo l'eventuale prefisso "loc:"), con il resto come possibile nome. */
function pairAtStart(s: string): { lat: number; lng: number; rest: string } | null {
  const t = s.trim().replace(/^loc:\s*/i, '');
  const m = PAIR.exec(t);
  if (!m) return null;
  return { lat: Number(m[1]), lng: Number(m[2]), rest: t.slice(m[0].length) };
}

/** Coppia esatta "lat,lng" (eventualmente seguita da ",zoom" o "(nome)"). */
function pairValue(v: string | null): SharedLocation | null {
  if (v === null) return null;
  const p = pairAtStart(decode(v));
  if (!p) return null;
  const rest = p.rest.trim();
  const named = /^\((.*)\)$/.exec(rest);
  if (rest && !named && !/^,/.test(rest)) return null; // es. "46.5,11.8 via Roma": non è una coppia pulita
  const zoom = /^,\s*(\d+(?:\.\d+)?)z?(?:,|$)/.exec(rest);
  return loc(p.lat, p.lng, { label: named?.[1], zoom: zoom ? Number(zoom[1]) : undefined });
}

/**
 * URI `geo:` (RFC 5870 e variante Android): `geo:46.5,11.8`, `geo:46.5,11.8,2200;u=10`,
 * `geo:0,0?q=46.5,11.8(Rifugio)`, `geo:46.5,11.8?z=15`, `geo:46.5,11.8?q=Rifugio`.
 */
export function parseGeoUri(uri: string): SharedLocation | null {
  const m = /^geo:([^?#]*)(?:\?([^#]*))?/i.exec(uri.trim());
  if (!m) return null;
  const path = decode(m[1]);
  const params = new Map<string, string>();
  for (const part of (m[2] ?? '').split('&')) {
    const i = part.indexOf('=');
    if (i > 0) params.set(part.slice(0, i).toLowerCase(), part.slice(i + 1));
  }
  const z = params.has('z') ? Number(params.get('z')) : undefined;
  const q = params.has('q') ? decode(params.get('q')!) : '';
  // q con coordinate ha la precedenza (Android usa geo:0,0?q=lat,lng(nome)).
  const fromQ = q ? pairAtStart(q) : null;
  if (fromQ) {
    const named = /^\s*\((.*)\)\s*$/.exec(fromQ.rest);
    const r = loc(fromQ.lat, fromQ.lng, { label: named?.[1], zoom: z });
    if (r) return r;
  }
  const p = pairAtStart(path.split(';')[0]);
  if (!p) return null;
  // Altrimenti q è un nome o un indirizzo (geo:46.5,11.8?q=Rifugio): vale come nome del punto.
  return loc(p.lat, p.lng, { label: q && !fromQ ? q : undefined, zoom: z });
}

/** Segmento di percorso Google Maps `/place/<nome>/`, se c'è e non è a sua volta una coppia di coordinate. */
function googlePlaceName(path: string): string | undefined {
  const m = /\/maps\/place\/([^/]+)/.exec(path);
  return m ? cleanLabel(decode(m[1])) : undefined;
}

function isGoogleMaps(u: URL): boolean {
  const h = u.hostname.toLowerCase();
  if (/^maps\.google\.[a-z.]+$/.test(h)) return true;
  return /^(www\.)?google\.[a-z.]+$/.test(h) && u.pathname.startsWith('/maps');
}

function parseGoogle(u: URL): SharedLocation | null {
  const path = decode(u.pathname);
  const name = googlePlaceName(u.pathname);
  // Il punto del luogo (data=…!3dLAT!4dLNG) è più preciso della posizione della camera (@lat,lng).
  const d = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(path + u.search);
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/.exec(path);
  const zoom = at?.[3] ? Number(at[3]) : undefined;
  if (d) return loc(Number(d[1]), Number(d[2]), { label: name, zoom });
  for (const k of ['q', 'query', 'll', 'center', 'destination', 'daddr', 'sll']) {
    const r = pairValue(u.searchParams.get(k));
    if (r) return loc(r.lat, r.lng, { label: r.label ?? name, zoom: r.zoom ?? (u.searchParams.has('z') ? Number(u.searchParams.get('z')) : zoom) });
  }
  // /maps/place/46.5,11.8 · /maps/search/46.5,+11.8 · /maps/dir/…/46.5,11.8
  const seg = /\/maps\/(?:place|search|dir(?:\/[^/]*)*?)\/(-?\d+(?:\.\d+)?),\s*([-+]?\d+(?:\.\d+)?)/.exec(path);
  if (seg) return loc(Number(seg[1]), Number(seg[2]), { label: name, zoom });
  if (at) return loc(Number(at[1]), Number(at[2]), { label: name, zoom });
  return null;
}

function parseApple(u: URL): SharedLocation | null {
  const p = u.searchParams;
  const name = p.get('name') ?? p.get('q') ?? undefined;
  const zoom = p.has('z') ? Number(p.get('z')) : undefined;
  for (const k of ['coordinate', 'll', 'q', 'sll', 'center', 'daddr']) {
    const r = pairValue(p.get(k));
    if (r) return loc(r.lat, r.lng, { label: k === 'q' ? p.get('name') ?? undefined : name, zoom });
  }
  return null;
}

/** Frammento `#map=z/lat/lng` (OpenStreetMap) o `#z/lat/lng/…` (MapLibre, anche questa app). */
function parseMapHash(hash: string): SharedLocation | null {
  const m = /^#(?:map=)?(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)(?:[/&]|$)/.exec(hash);
  return m ? loc(Number(m[2]), Number(m[3]), { zoom: Number(m[1]) }) : null;
}

function parseOsm(u: URL): SharedLocation | null {
  const p = u.searchParams;
  const zoom = p.has('zoom') ? Number(p.get('zoom')) : undefined;
  if (p.has('mlat') && p.has('mlon')) return loc(Number(p.get('mlat')), Number(p.get('mlon')), { zoom });
  return parseMapHash(u.hash) ?? (p.has('lat') && p.has('lon') ? loc(Number(p.get('lat')), Number(p.get('lon')), { zoom }) : null);
}

/** Altri siti con le coordinate nel link (Komoot, Bing, HERE, Waze, Mapy, outdooractive, link generici). */
function parseGeneric(u: URL): SharedLocation | null {
  const p = u.searchParams;
  const path = decode(u.pathname);
  // Komoot e altri: …/@46.5,11.8,13z
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/.exec(path);
  if (at) return loc(Number(at[1]), Number(at[2]), { zoom: at[3] ? Number(at[3]) : undefined });
  // Bing: cp=46.5~11.8 · lvl=15
  const cp = /^(-?\d+(?:\.\d+)?)~(-?\d+(?:\.\d+)?)$/.exec(p.get('cp') ?? '');
  if (cp) return loc(Number(cp[1]), Number(cp[2]), { zoom: p.has('lvl') ? Number(p.get('lvl')) : undefined });
  // Waze ll=, HERE map=lat,lng,zoom, generici q= / query= / center=
  for (const k of ['ll', 'map', 'center', 'q', 'query', 'coordinate']) {
    const r = pairValue(p.get(k));
    if (r) return r;
  }
  // Mapy.cz: x=lng&y=lat
  if (/(^|\.)mapy\.(cz|com)$/.test(u.hostname) && p.has('x') && p.has('y')) return loc(Number(p.get('y')), Number(p.get('x')), { zoom: p.has('z') ? Number(p.get('z')) : undefined });
  for (const [la, lo] of [['lat', 'lng'], ['lat', 'lon'], ['latitude', 'longitude'], ['mlat', 'mlon']]) {
    if (p.has(la) && p.has(lo)) return loc(Number(p.get(la)), Number(p.get(lo)), { zoom: p.has('zoom') ? Number(p.get('zoom')) : p.has('z') ? Number(p.get('z')) : undefined });
  }
  return parseMapHash(u.hash);
}

/** Coordinate da un singolo link (geo:, http, https). Null se il link non ne contiene. */
export function parseLocationUrl(raw: string): SharedLocation | null {
  const s = raw.trim();
  if (/^geo:/i.test(s)) return parseGeoUri(s);
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = u.hostname.toLowerCase();
  if (isGoogleMaps(u)) return parseGoogle(u);
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return null; // ricerca e altre pagine Google: non sono mappe
  if (h === 'maps.apple.com' || h === 'maps.apple') return parseApple(u);
  if (/(^|\.)openstreetmap\.(org|de|fr)$/.test(h) || h === 'osm.org') return parseOsm(u);
  return parseGeneric(u);
}

const DMS_PART = String.raw`(\d{1,3})\s*°\s*(?:(\d{1,2}(?:\.\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|''|′′)\s*)?([NSEWO])(?![A-Za-z])`;
const DMS_RE = new RegExp(`${DMS_PART}[\\s,;]*${DMS_PART}`);
/** Decimali: almeno tre cifre dopo il punto, così orari e prezzi ("9.30", "17.45") non diventano coordinate. */
const DEC_NUM = String.raw`[-+]?\d{1,3}\.\d{3,}`;
// Emisferi solo in maiuscolo e isolati, così una parola come "pass 46.534" non diventa "S 46.534".
const DEC_RE = new RegExp(
  String.raw`(?:(?<![A-Za-z])([NS])\s*)?(?<![\d.])(${DEC_NUM})\s*°?\s*(?:([NS])(?![A-Za-z]))?\s*[,;/\s]\s*(?:(?<![A-Za-z])([EWO])\s*)?(${DEC_NUM})(?![\d.])\s*°?\s*(?:([EWO])(?![A-Za-z]))?`,
);

/** Testo senza le coordinate scritte (per ricavarne il nome del luogo). */
function stripCoords(t: string): string {
  return t.replace(new RegExp(DMS_RE.source, 'g'), ' ').replace(new RegExp(DEC_RE.source, 'g'), ' ');
}

/** Gradi, primi, secondi con emisfero: `46°30'12.5"N 11°48'00.0"E` (formato mostrato da Google Maps). */
export function parseDms(text: string): SharedLocation | null {
  const m = DMS_RE.exec(text);
  if (!m) return null;
  const val = (d: string, mi?: string, se?: string) => Number(d) + Number(mi ?? 0) / 60 + Number(se ?? 0) / 3600;
  const a = { v: val(m[1], m[2], m[3]), h: m[4].toUpperCase() };
  const b = { v: val(m[5], m[6], m[7]), h: m[8].toUpperCase() };
  const isLat = (h: string) => h === 'N' || h === 'S';
  if (isLat(a.h) === isLat(b.h)) return null;
  const [la, lo] = isLat(a.h) ? [a, b] : [b, a];
  // "O" = Ovest (coordinate scritte in italiano).
  return loc(la.h === 'S' ? -la.v : la.v, lo.h === 'W' || lo.h === 'O' ? -lo.v : lo.v);
}

/**
 * Coordinate decimali nel testo: "46.5, 11.8", "46.53210 11.81234", "46.5°N 11.8°E", "N 46.5 E 11.8".
 * Servono almeno tre decimali per numero, per non scambiare per coordinate numeri qualsiasi (orari, prezzi).
 */
export function parseDecimalText(text: string): SharedLocation | null {
  const m = DEC_RE.exec(text);
  if (!m) return null;
  const ns = (m[1] ?? m[3] ?? 'N').toUpperCase();
  const ew = (m[4] ?? m[6] ?? 'E').toUpperCase();
  const lat = Number(m[2]) * (ns === 'S' ? -1 : 1);
  const lng = Number(m[5]) * (ew === 'W' || ew === 'O' ? -1 : 1);
  return loc(lat, lng);
}

const URL_RE = /\b(?:geo:[^\s<>"']+|https?:\/\/[^\s<>"']+)/gi;

/** Link trovati nel testo, senza la punteggiatura finale (es. "… https://x.y/z)." → "https://x.y/z"). */
export function extractUrls(text: string): string[] {
  return [...text.matchAll(URL_RE)].map((m) => trimUrl(m[0]));
}

/** Toglie la punteggiatura finale; la parentesi chiusa solo se non ne chiude una aperta nel link (es. `geo:…(nome)`). */
function trimUrl(s: string): string {
  for (;;) {
    const last = s.at(-1) ?? '';
    const unbalanced = last === ')' && s.split('(').length < s.split(')').length;
    if (!unbalanced && !/[.,;:!?\]}>»"']/.test(last)) return s;
    s = s.slice(0, -1);
  }
}

/** Primo link breve noto nel testo (maps.app.goo.gl, goo.gl/maps…), da risolvere tramite il Worker. */
export function findShortLink(text: string): string | null {
  for (const s of extractUrls(text)) {
    if (isShortLink(s)) return s;
  }
  return null;
}

/** Link brevi di mappe senza coordinate: il Worker segue i rinvii solo per questi (worker/shortLink.ts). */
export function isShortLink(s: string): boolean {
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const h = u.hostname.toLowerCase();
  if (h === 'maps.app.goo.gl') return u.pathname.length > 1;
  if (h === 'goo.gl') return u.pathname.startsWith('/maps/') && u.pathname.length > 6;
  if (h === 'g.co') return u.pathname.startsWith('/kgs/');
  return false;
}

/** Nome dal testo condiviso: la prima riga che non è un link, né coordinate, né una frase di servizio. */
function labelFromText(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const t = stripCoords(line.replace(URL_RE, ' ')).replace(/[:\-–—,;\s]+$/, '').trim();
    if (!t || /^(posizione|location|segnaposto( inserito)?|dropped pin|pin)$/i.test(t)) continue;
    const l = cleanLabel(t);
    if (l) return l;
  }
  return undefined;
}

/**
 * Posizione da testo libero condiviso (WhatsApp, Google Maps, note…): prima i link con coordinate, poi le
 * coordinate scritte (decimali o gradi/primi/secondi). Il nome viene dal link, altrimenti dalla prima riga
 * di testo, altrimenti da `title`.
 */
export function parseSharedText(text: string, title?: string): SharedLocation | null {
  let found: SharedLocation | null = null;
  for (const u of extractUrls(text)) {
    found = parseLocationUrl(u);
    if (found) break;
  }
  found ??= parseDms(text) ?? parseDecimalText(text);
  if (!found) return null;
  const label = found.label ?? labelFromText(text) ?? cleanLabel(title);
  return label ? { ...found, label } : found;
}

/** Parametri ricevuti dall'app: `title`, `text`, `url` (share_target) e `geo` (protocol_handlers). */
export interface SharedParams {
  title?: string;
  text?: string;
  url?: string;
  geo?: string;
}

const KEYS = ['title', 'text', 'url', 'geo'] as const;

/** Parametri della condivisione presenti nella query della pagina, o null se la pagina è stata aperta normalmente. */
export function sharedParams(search: URLSearchParams): SharedParams | null {
  const out: SharedParams = {};
  for (const k of KEYS) {
    const v = search.get(k);
    if (v) out[k] = v.slice(0, 4000);
  }
  return Object.keys(out).length ? out : null;
}

/** Query della pagina senza i parametri della condivisione (per history.replaceState). */
export function withoutSharedParams(search: string): string {
  const p = new URLSearchParams(search);
  for (const k of KEYS) p.delete(k);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export type SharedResult = { kind: 'location'; location: SharedLocation } | { kind: 'short-link'; url: string; label?: string } | { kind: 'none' };

/** Cosa fare con una condivisione: punto pronto, link breve da risolvere, oppure niente di utilizzabile. */
export function interpretShared(p: SharedParams): SharedResult {
  // Android spesso mette il link in `text` e lascia vuoto `url`; geo arriva intero come "geo:…".
  const text = [p.geo, p.url, p.text].filter(Boolean).join('\n');
  const location = parseSharedText(text, p.title);
  if (location) return { kind: 'location', location };
  const short = findShortLink(text);
  if (short) {
    const label = labelFromText(p.text ?? '') ?? cleanLabel(p.title);
    return label ? { kind: 'short-link', url: short, label } : { kind: 'short-link', url: short };
  }
  return { kind: 'none' };
}

/**
 * Nome o indirizzo in un link di mappa senza coordinate (es. link breve di Google Maps risolto in
 * `maps.google.com/maps?q=Rifugio+Boè,+Canazei&ftid=…`): si può cercare per nome, con risultato approssimato.
 */
export function placeQuery(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!isGoogleMaps(u) && u.hostname !== 'maps.apple.com') return null;
  const q = u.searchParams.get('q') ?? u.searchParams.get('query') ?? u.searchParams.get('name') ?? googlePlaceName(u.pathname) ?? null;
  const t = q?.replace(/\s+/g, ' ').trim().slice(0, 200);
  return t && !pairAtStart(t) ? t : null;
}
