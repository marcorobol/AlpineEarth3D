/**
 * Attribuzioni delle fonti presenti nella vista (funzioni pure, testate).
 *
 * MapLibre elenca ogni sorgente con uno strato visibile, anche se non copre la vista: con le
 * ortofoto dei paesi confinanti sempre accese la striscia arrivava a 11 righe sul telefono. Qui si
 * tengono solo le sorgenti il cui riquadro e livello minimo coprono la vista, e se ne ricava una
 * riga breve sempre visibile; l'elenco completo resta dietro il pulsante ⓘ.
 *
 * Regole verificate il 2026-12-07 (SOURCES.md): OpenStreetMap visibile senza interazione e
 * "OpenStreetMap" collegato a /copyright; EOxCloudless "clearly visible" nell'interfaccia; CC BY
 * "in any reasonable manner based on the medium".
 */

export type LngLatBox = [number, number, number, number];

/**
 * Metadato degli strati di servizio, trasparenti (tengono caricate tessere da interrogare): non mostrano dati, quindi
 * da soli non fanno citare la fonte. Esempio: con nomi e sentieri spenti restavano OpenFreeMap e OpenStreetMap.
 */
export const HELPER_LAYER = { 'ae3d:helper': true } as const;

export const isHelperLayer = (l: { metadata?: unknown }): boolean =>
  typeof l.metadata === 'object' && l.metadata !== null && (l.metadata as Record<string, unknown>)['ae3d:helper'] === true;

/** Sorgente della mappa, come la vede il controllo delle attribuzioni. */
export interface CreditSource {
  id: string;
  type: string;
  attribution?: string;
  bounds?: LngLatBox;
  minzoom?: number;
  tileSize?: number;
}

export interface ShortCredit {
  text: string;
  href?: string;
}

/**
 * La fonte ha disegnato qualcosa nelle tessere a schermo? undefined se nessuna di quelle tessere ha ancora un esito
 * (in caricamento, o fonte non a cascata), così l'attribuzione non sparisce mentre le tessere arrivano.
 */
export function drewAny(tiles: { z: number; x: number; y: number }[], drew: (z: number, x: number, y: number) => boolean | undefined): boolean | undefined {
  let known = false;
  for (const t of tiles) {
    const d = drew(t.z, t.x, t.y);
    if (d) return true;
    if (d === false) known = true;
  }
  return known ? false : undefined;
}

const boxesTouch = (a: LngLatBox, b: LngLatBox): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Attribuzioni (HTML) delle sorgenti usate che coprono la vista, senza doppioni, nell'ordine dato
 * (chi chiama passa prima le sorgenti disegnate sopra). Le sorgenti raster da 256 px si caricano un
 * livello sopra lo zoom della mappa, come fa MapLibre. `inUse(s)`: per le foto a cascata e le parti del terreno HD,
 * true se qualche tessera a schermo ha pixel della fonte, false se nessuna (coperte da fonti sopra o senza dati), undefined se non
 * si sa: allora decidono riquadro e zoom.
 */
export function activeAttributions(
  sources: CreditSource[],
  view: { bounds: LngLatBox; zoom: number },
  inUse: (s: CreditSource) => boolean | undefined = () => undefined,
): string[] {
  const out: string[] = [];
  for (const s of sources) {
    if (!s.attribution || out.includes(s.attribution)) continue;
    // Foto a cascata: si sa quali tessere a schermo hanno dato pixel visibili; le altre fonti, per riquadro e zoom.
    const used = inUse(s);
    if (used === false) continue;
    if (used === true) {
      out.push(s.attribution);
      continue;
    }
    if (s.bounds && !boxesTouch(s.bounds, view.bounds)) continue;
    const tileZoom = view.zoom + (s.type === 'raster' && (s.tileSize ?? 512) <= 256 ? 1 : 0);
    if (s.minzoom !== undefined && tileZoom < s.minzoom) continue;
    out.push(s.attribution);
  }
  return out;
}

/**
 * Un'attribuzione composta (il terreno HD: "DSM Bolzano; DTM Trentino; …; Mapterhorn") diventa una
 * voce per parte, ciascuna con il riquadro della sua fonte: così Bolzano e Trento compaiono solo lì.
 */
export function splitCredit(src: CreditSource, areas: { test: RegExp; bounds: LngLatBox }[]): CreditSource[] {
  if (!src.attribution) return [src];
  return splitTopLevel(src.attribution).map((part, i) => ({
    ...src,
    id: `${src.id}#${i}`,
    attribution: part,
    bounds: areas.find((a) => a.test.test(stripTags(part)))?.bounds ?? src.bounds,
  }));
}

/** Divide su "; " solo fuori dalle parentesi (le fonti di Mapterhorn restano insieme). */
function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ';' && depth === 0 && text[i + 1] === ' ') {
      out.push(text.slice(start, i));
      start = i + 2;
    }
  }
  out.push(text.slice(start));
  return out;
}

const OSM: ShortCredit = { text: 'OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' };

/** Nome breve per ogni titolare; il testo tra parentesi (fonti di un mosaico, licenze) non conta. */
const RULES: { test: RegExp; credit: (full: string) => ShortCredit }[] = [
  { test: /EOxCloudless/, credit: (full) => ({ text: `EOxCloudless by EOX (Copernicus Sentinel ${/data (\d{4})/.exec(full)?.[1] ?? ''})`.replace(' )', ')') }) },
  { test: /Copernicus Data Space/, credit: () => ({ text: 'Copernicus Sentinel-2' }) },
  { test: /AGEA/, credit: () => ({ text: 'AGEA' }) },
  { test: /Bolzano/, credit: () => ({ text: 'Prov. Bolzano' }) },
  { test: /Trento|\bPAT\b/, credit: () => ({ text: 'PAT Trento' }) },
  { test: /swisstopo/, credit: () => ({ text: 'swisstopo' }) },
  { test: /basemap\.at/, credit: () => ({ text: 'basemap.at' }) },
  { test: /Bayerische Vermessungsverwaltung/, credit: () => ({ text: 'Bayer. Vermessungsverwaltung' }) },
  { test: /IGN/, credit: () => ({ text: 'IGN' }) },
  { test: /Mapterhorn/, credit: () => ({ text: 'Mapterhorn' }) },
  { test: /\bEsri\b/, credit: () => ({ text: 'Powered by Esri (Vantor, Earthstar Geographics)', href: 'https://www.esri.com' }) },
  { test: /Kartverket/, credit: () => ({ text: 'Kartverket' }) },
  { test: /Copernicus Land Monitoring/, credit: () => ({ text: 'Copernicus Land Monitoring' }) },
  { test: /Open-Meteo/, credit: () => ({ text: 'Open-Meteo.com', href: 'https://open-meteo.com' }) },
  { test: /OpenFreeMap/, credit: () => ({ text: 'OpenFreeMap' }) },
  { test: /OpenMapTiles/, credit: () => ({ text: 'OpenMapTiles' }) },
  { test: /OpenStreetMap/, credit: () => OSM },
  // Itinerari e uscite: solo il sito nella riga breve; autori e licenze nell'elenco completo.
  { test: /Camptocamp/, credit: () => ({ text: 'Camptocamp.org', href: 'https://www.camptocamp.org' }) },
  // Itinerari dei club alpini: la licenza CC BY-ND chiede il titolare in vista.
  { test: /ÖAV/, credit: () => ({ text: 'ÖAV, DAV, AVS' }) },
  { test: /Petzl/, credit: () => ({ text: 'Petzl Foundation' }) },
  { test: /skitour\.fr/, credit: () => ({ text: 'skitour.fr', href: 'https://skitour.fr' }) },
];

export const stripTags = (html: string): string =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&copy;/g, '©')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Riga breve: un nome per titolare, senza doppioni. Ricerca (Photon) solo nell'elenco completo. */
export function shortCredits(attributions: string[]): ShortCredit[] {
  const out: ShortCredit[] = [];
  const add = (c: ShortCredit) => {
    if (!out.some((x) => x.text === c.text)) out.push(c);
  };
  for (const html of attributions) {
    const full = stripTags(html);
    if (/Photon/.test(full)) continue;
    const main = full.replace(/\([^)]*\)/g, '');
    const hits = RULES.filter((r) => r.test.test(main));
    if (hits.length) hits.forEach((r) => add(r.credit(full)));
    else add({ text: main.length > 40 ? `${main.slice(0, 39)}…` : main });
  }
  // Sentinel-2 del giorno ed EOxCloudless insieme: un solo nome, senza ripetere "Copernicus Sentinel".
  const s2 = out.findIndex((c) => c.text === 'Copernicus Sentinel-2');
  const eox = out.find((c) => c.text.startsWith('EOxCloudless'));
  if (s2 >= 0 && eox) {
    const year = /(\d{4})\)$/.exec(eox.text)?.[1];
    eox.text = `EOxCloudless by EOX${year ? ` (${year})` : ''} e Copernicus Sentinel-2`;
    out.splice(s2, 1);
  }
  return out;
}
