/**
 * Bollettino valanghe Euregio (Tirolo, Alto Adige, Trentino) in formato CAAMLv6, da avalanche.report (CC BY 4.0,
 * SOURCES.md). I testi si mostrano come pubblicati; il «grado massimo» della zona è un nostro riassunto.
 */
export const BULLETIN_URL = 'https://avalanche.report/bulletins/latest/EUREGIO_it_CAAMLv6.json';
export const BULLETIN_SITE = 'https://valanghe.report/';
export const REGIONS_FILE = 'avalanche/euregio.geojson';

/** Scala europea: 0 = senza grado. Colori ufficiali EAWS. */
export const LEVELS: { label: string; color: string }[] = [
  { label: 'senza grado', color: '#c8c8c8' },
  { label: 'debole', color: '#ccff66' },
  { label: 'moderato', color: '#ffff00' },
  { label: 'marcato', color: '#ff9900' },
  { label: 'forte', color: '#ff0000' },
  { label: 'molto forte', color: '#7a0000' },
];
const VALUE: Record<string, number> = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
export const levelOf = (main: string): number => VALUE[main] ?? 0;

export const PROBLEMS: Record<string, string> = {
  new_snow: 'neve fresca',
  wind_slab: 'neve ventata',
  persistent_weak_layers: 'strati deboli persistenti',
  wet_snow: 'neve bagnata',
  gliding_snow: 'valanghe di slittamento',
  cornices: 'cornici',
  no_distinct_avalanche_problem: 'nessun problema particolare',
  favourable_situation: 'situazione favorevole',
};

interface Elevation {
  lowerBound?: string;
  upperBound?: string;
}

interface CaamlBulletin {
  publicationTime: string;
  validTime: { startTime: string; endTime: string };
  regions: { regionID: string; name: string }[];
  dangerRatings?: { mainValue: string; elevation?: Elevation; validTimePeriod?: string }[];
  avalancheProblems?: { problemType: string; elevation?: Elevation; aspects?: string[]; validTimePeriod?: string }[];
  avalancheActivity?: { highlights?: string; comment?: string };
  snowpackStructure?: { comment?: string };
  tendency?: { highlights?: string }[];
}

/** Un problema valanghivo con le sue quote ed esposizioni, per confrontarlo col terreno. */
export interface Hazard {
  label: string;
  lower?: string;
  upper?: string;
  /** N, NE, … NW come nel bollettino; vuoto = tutte o non indicate. */
  aspects: string[];
}

export interface RegionReport {
  hazards: Hazard[];
  id: string;
  name: string;
  level: number;
  ratings: { level: number; where: string }[];
  problems: string[];
  texts: { title: string; text: string }[];
  publication: string;
  validFrom: string;
  validTo: string;
}

const bound = (v: string): string => (v === 'treeline' ? 'limite del bosco' : `${v} m`);
const when = (p?: string): string => (p === 'earlier' ? ', prima parte del giorno' : p === 'later' ? ', più tardi' : '');

/** Fascia di quota come testo: sopra, sotto, tra, o ovunque. */
export function elevationText(e?: Elevation): string {
  if (e?.lowerBound && e.upperBound) return `tra ${bound(e.lowerBound)} e ${bound(e.upperBound)}`;
  if (e?.lowerBound) return `sopra ${e.lowerBound === 'treeline' ? 'il limite del bosco' : bound(e.lowerBound)}`;
  if (e?.upperBound) return `sotto ${e.upperBound === 'treeline' ? 'il limite del bosco' : bound(e.upperBound)}`;
  return 'a tutte le quote';
}

const clean = (s?: string): string => (s ?? '').replace(/<br\s*\/?>/gi, '\n').trim();
/** Esposizioni in senso orario da nord. */
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const aspects = (a?: string[]): string =>
  a?.length ? `, esposizioni ${[...a].sort((x, y) => COMPASS.indexOf(x) - COMPASS.indexOf(y)).map((x) => x.replaceAll('W', 'O')).join(' ')}` : '';

/** Un rapporto per micro-regione. Errore se il file non ha la forma attesa. */
export function parseBulletin(json: unknown): Map<string, RegionReport> {
  const list = (json as { bulletins?: CaamlBulletin[] }).bulletins;
  if (!Array.isArray(list)) throw new Error('bollettino non riconosciuto');
  const out = new Map<string, RegionReport>();
  for (const b of list) {
    const ratings = (b.dangerRatings ?? []).map((r) => ({ level: levelOf(r.mainValue), where: `${elevationText(r.elevation)}${when(r.validTimePeriod)}` }));
    const base = {
      level: Math.max(0, ...ratings.map((r) => r.level)),
      ratings,
      hazards: (b.avalancheProblems ?? [])
        .filter((p) => p.problemType !== 'no_distinct_avalanche_problem' && p.problemType !== 'favourable_situation')
        .map((p) => ({ label: PROBLEMS[p.problemType] ?? p.problemType, lower: p.elevation?.lowerBound, upper: p.elevation?.upperBound, aspects: p.aspects ?? [] })),
      problems: (b.avalancheProblems ?? []).map((p) => `${PROBLEMS[p.problemType] ?? p.problemType} (${elevationText(p.elevation)}${aspects(p.aspects)}${when(p.validTimePeriod)})`),
      texts: [
        { title: 'In breve', text: clean(b.avalancheActivity?.highlights) },
        { title: 'Situazione valanghe', text: clean(b.avalancheActivity?.comment) },
        { title: 'Manto nevoso', text: clean(b.snowpackStructure?.comment) },
        { title: 'Tendenza', text: clean(b.tendency?.[0]?.highlights) },
      ].filter((t) => t.text),
      publication: b.publicationTime,
      validFrom: b.validTime.startTime,
      validTo: b.validTime.endTime,
    };
    for (const r of b.regions) out.set(r.regionID, { id: r.regionID, name: r.name, ...base });
  }
  return out;
}

/** Scaduto: un bollettino vecchio non si mostra come attuale. */
export const expired = (r: { validTo: string }, now: number): boolean => now > Date.parse(r.validTo);

export function warningService(regionId: string): string {
  if (regionId.startsWith('AT-07')) return 'Avalanche Warning Service of the Province of Tyrol';
  if (regionId.startsWith('IT-32-BZ')) return 'Avalanche Warning Service of the Autonomous Province of Bolzano';
  return 'Avalanche Warning Service of the Autonomous Province of Trento';
}
