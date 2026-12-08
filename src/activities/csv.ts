/**
 * activities.csv dell'archivio Strava ("Scarica il tuo account"). Le intestazioni non sono documentate da Strava:
 * quelle usate qui ("Activity ID", "Activity Date", "Activity Name", "Activity Type", "Elapsed Time", "Moving Time",
 * "Distance", "Elevation Gain", "Filename") vengono da parser di terzi e da segnalazioni della comunità
 * (SOURCES.md, 2026-12-08). Alcune colonne sono ripetute (es. "Distance", "Elapsed Time"): si tengono tutti i
 * valori e si sceglie quello coerente con la traccia (importer.ts). Le varianti italiane delle intestazioni sono
 * un'ipotesi (archivio con lingua italiana non visto): se nessuna intestazione è riconosciuta, la colonna del file
 * si trova dal contenuto ("activities/….gpx.gz") e il resto si ricava dalle tracce.
 */

/** CSV RFC 4180: campi tra virgolette con virgole, a capo e "" raddoppiate; fine riga LF o CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; // BOM
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

/** Dati di una riga di activities.csv; distanze e tempi ripetuti come elenco di candidati. */
export interface CsvActivity {
  stravaId?: number;
  name?: string;
  type?: string;
  /** Activity Date come scritta (formato non documentato). */
  date?: string;
  distances: number[];
  movingS?: number;
  elapsedS: number[];
  gainM?: number;
  /** Nome del file senza cartelle, es. "3517781504.fit.gz". */
  file: string;
}

type Role = 'id' | 'date' | 'name' | 'type' | 'elapsed' | 'moving' | 'distance' | 'gain' | 'file';

const HEADERS: Record<Role, string[]> = {
  id: ['activity id', 'id attività', 'id attivita'],
  date: ['activity date', 'data attività', 'data attivita'],
  name: ['activity name', 'nome attività', 'nome attivita'],
  type: ['activity type', 'tipo di attività', 'tipo attività', 'tipo di attivita', 'tipo attivita'],
  elapsed: ['elapsed time', 'tempo trascorso'],
  moving: ['moving time', 'tempo in movimento'],
  distance: ['distance', 'distanza'],
  gain: ['elevation gain', 'dislivello positivo', 'guadagno di quota'],
  file: ['filename', 'nome file', 'nome del file'],
};

/** Numero scritto con punto o virgola decimale e separatori delle migliaia ("1,234.5", "1.234,5", "12,5"). */
export function parseLooseNumber(s: string | undefined): number {
  if (s === undefined) return NaN;
  let t = s.trim().replace(/\s/g, '');
  if (!t) return NaN;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) t = lastDot > lastComma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  else if (lastComma >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export const baseName = (path: string): string => path.split(/[\\/]/).pop()!.toLowerCase();

/** Righe di activities.csv indicizzate per nome del file della traccia. Le righe senza file (manuali) si saltano. */
export function stravaCsvIndex(text: string): Map<string, CsvActivity> {
  const rows = parseCsv(text);
  const out = new Map<string, CsvActivity>();
  if (rows.length < 2) return out;
  const head = rows[0].map((x) => x.trim().toLowerCase());
  const cols = (role: Role) => head.flatMap((x, i) => (HEADERS[role].includes(x) ? [i] : []));
  const col = Object.fromEntries((Object.keys(HEADERS) as Role[]).map((r) => [r, cols(r)])) as Record<Role, number[]>;
  if (!col.file.length) {
    // Intestazioni non riconosciute: colonna con percorsi "activities/…".
    const i = rows[1].findIndex((x) => /(^|\/)activities\/[^/]+\.(gpx|tcx|fit)(\.gz)?$/i.test(x.trim()));
    if (i >= 0) col.file = [i];
  }
  if (!col.file.length) return out;
  const first = (r: string[], role: Role) => (col[role].length ? r[col[role][0]]?.trim() || undefined : undefined);
  for (const r of rows.slice(1)) {
    const path = first(r, 'file');
    // Strava scrive talvolta "#error#" al posto del nome (difetto dell'esportazione segnalato da terzi).
    if (!path || !/\.(gpx|tcx|fit)(\.gz)?$/i.test(path)) continue;
    const id = Number(first(r, 'id'));
    const gain = parseLooseNumber(first(r, 'gain'));
    const moving = parseLooseNumber(first(r, 'moving'));
    out.set(baseName(path), {
      ...(Number.isSafeInteger(id) && id > 0 ? { stravaId: id } : {}),
      name: first(r, 'name'),
      type: first(r, 'type'),
      date: first(r, 'date'),
      distances: col.distance.map((i) => parseLooseNumber(r[i])).filter((x) => Number.isFinite(x) && x >= 0),
      elapsedS: col.elapsed.map((i) => parseLooseNumber(r[i])).filter((x) => Number.isFinite(x) && x >= 0),
      ...(Number.isFinite(gain) && gain >= 0 ? { gainM: gain } : {}),
      ...(Number.isFinite(moving) && moving >= 0 ? { movingS: moving } : {}),
      file: baseName(path),
    });
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * "Activity Date" in ms Unix. Formato atteso (ipotesi, da esempi di terzi): "Jan 5, 2020, 9:15:32 AM" in UTC;
 * accettato anche ISO 8601. NaN se non riconosciuta (si usa il tempo del file).
 */
export function parseCsvDate(s: string | undefined): number {
  if (!s) return NaN;
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(t) ? t : `${t.replace(' ', 'T')}Z`);
  const m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AP]M)?$/i.exec(t);
  if (!m) return NaN;
  const mon = MONTHS.indexOf(m[1].toLowerCase());
  if (mon < 0) return NaN;
  let h = Number(m[4]) % (m[7] ? 12 : 24);
  if (m[7]?.toUpperCase() === 'PM') h += 12;
  return Date.UTC(Number(m[3]), mon, Number(m[2]), h, Number(m[5]), Number(m[6] ?? 0));
}
