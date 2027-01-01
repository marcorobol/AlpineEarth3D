/**
 * Riquadri del modello preparati dal Worker (worker/field.ts) per il tempo significativo: griglia fissa di riquadri,
 * più un livello rado di tutte le Alpi per le viste larghe, e il formato compatto con cui viaggiano. Per ora solo ICON 2I.
 * Codice puro, usato dall'app e dal Worker.
 */
export const FIELD_MODEL = 'italia_meteo_arpae_icon_2i';
export const GRID = { nx: 761, ny: 761, lonMin: 3, latMin: 33.7, dx: 0.025, dy: 0.02 };
/** Punti per riquadro: 2° × 1,5°. */
export const CELL = { nx: 80, ny: 75 };
/** Passo del livello rado (10 km) e zona che copre [O, S, E, N]. */
export const OVERVIEW = { step: 4, box: [3, 43, 17.5, 49] as const };
// Il nome del livello rado porta il passo: cambiandolo, le risposte già in cache non si mescolano con le nuove.
/** Oltre tanti riquadri conviene il livello rado. */
export const MAX_CELLS = 9;
/**
 * Le variabili di un riquadro arrivano in due richieste: con tutte e sei il Worker superava i 10 ms di calcolo del piano
 * gratuito (mediana 12–16 ms, con tre 7; misurati il 2026-12-31).
 */
const WEATHER_GROUPS = [
  ['precipitation', 'snowfall_water_equivalent', 'snowfall_height'],
  ['cloud_cover', 'cloud_cover_low', 'weather_code'],
];
export const FIELD_WEATHER = WEATHER_GROUPS.flat();
/** Vento medio (velocità e direzione da cui viene) e raffiche, per le scie. */
export const FIELD_WIND = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'];
/** In fondo il vento: i numeri dei gruppi del tempo restano quelli di prima. */
export const FIELD_GROUPS = [...WEATHER_GROUPS, FIELD_WIND];
/** Valori interi a 16 bit: nei file la pioggia va a passi di 0,1 mm. */
const SCALES: Record<string, number> = { precipitation: 10, snowfall_water_equivalent: 10, wind_speed_10m: 10, wind_gusts_10m: 10 };
const MISSING = -32768;

/** Punti della griglia [x0, x1) × [y0, y1), uno ogni `step`. */
export interface Window {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  step: number;
}

const clamp = (v: number, max: number): number => Math.max(0, Math.min(max, v));
const column = (lng: number): number => Math.floor((lng - GRID.lonMin) / GRID.dx);
const row = (lat: number): number => Math.floor((lat - GRID.latMin) / GRID.dy);

/** Il riquadro `i-j` o il livello rado (`alpi10`); null se non esiste. */
export function cellWindow(id: string): Window | null {
  if (id === 'alpi10') {
    const [w, s, e, n] = OVERVIEW.box;
    return { x0: column(w), x1: clamp(column(e) + 1, GRID.nx), y0: row(s), y1: clamp(row(n) + 1, GRID.ny), step: OVERVIEW.step };
  }
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(id);
  if (!m) return null;
  const x0 = Number(m[1]) * CELL.nx;
  const y0 = Number(m[2]) * CELL.ny;
  if (x0 >= GRID.nx || y0 >= GRID.ny) return null;
  return { x0, x1: Math.min(GRID.nx, x0 + CELL.nx), y0, y1: Math.min(GRID.ny, y0 + CELL.ny), step: 1 };
}

/**
 * Le variabili di ogni richiesta: il livello rado ha trenta volte i punti di un riquadro, quindi una alla volta. Il vento
 * lì non c'è: a un punto ogni 10 km il numero al centro sbagliava anche del doppio (2027-01-01), quindi si legge dai file.
 */
export const groupsOf = (cell: string): string[][] => (cell === 'alpi10' ? FIELD_WEATHER.map((v) => [v]) : FIELD_GROUPS);

/** I numeri delle richieste di un riquadro che portano almeno una delle variabili volute. */
export const requestsFor = (cell: string, wanted: readonly string[]): number[] => groupsOf(cell).flatMap((group, i) => (group.some((v) => wanted.includes(v)) ? [i] : []));

/**
 * I riquadri che coprono la zona [O, S, E, N]; il livello rado se sono troppi, nessuno se neanche quello la copre
 * (allora si leggono i file).
 */
export function cellsFor([w, s, e, n]: [number, number, number, number]): string[] {
  const index = (v: number, max: number, size: number): number => Math.floor(clamp(v, max - 1) / size);
  const out: string[] = [];
  for (let j = index(row(s), GRID.ny, CELL.ny); j <= index(row(n) + 1, GRID.ny, CELL.ny); j++)
    for (let i = index(column(w), GRID.nx, CELL.nx); i <= index(column(e) + 1, GRID.nx, CELL.nx); i++) out.push(`${i}-${j}`);
  if (out.length <= MAX_CELLS) return out;
  // Fuori dal dominio del modello non c'è comunque niente da mostrare.
  const [west, south, east, north] = OVERVIEW.box;
  const inside = Math.max(w, GRID.lonMin) >= west && Math.max(s, GRID.latMin) >= south && Math.min(e, GRID.lonMin + (GRID.nx - 1) * GRID.dx) <= east && Math.min(n, GRID.latMin + (GRID.ny - 1) * GRID.dy) <= north;
  return inside ? ['alpi10'] : [];
}

export interface Patch extends Window {
  /** Colonne e righe contenute. */
  nx: number;
  ny: number;
  values: Map<string, Float32Array>;
}

const size = (w: Window): [number, number] => [Math.ceil((w.x1 - w.x0) / w.step), Math.ceil((w.y1 - w.y0) / w.step)];

/** `data`: per variabile, tutti i punti della finestra (senza passo), riga per riga da sud. */
export function encodeField(w: Window, data: Map<string, ArrayLike<number>>): Uint8Array<ArrayBuffer> {
  const [nx, ny] = size(w);
  const width = w.x1 - w.x0;
  const names = [...data.keys()];
  const json = new TextEncoder().encode(JSON.stringify({ ...w, names }));
  // L'intestazione finisce a un multiplo di 2 byte, così i valori si leggono senza copie.
  const head = 4 + json.length + (json.length % 2);
  const out = new Uint8Array(head + names.length * nx * ny * 2);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  const values = new Int16Array(out.buffer, head);
  let k = 0;
  for (const name of names) {
    const from = data.get(name)!;
    const scale = SCALES[name] ?? 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const v = from[j * w.step * width + i * w.step];
        values[k++] = Number.isFinite(v) ? Math.max(-32767, Math.min(32767, Math.round(v * scale))) : MISSING;
      }
    }
  }
  return out;
}

export function decodeField(buffer: ArrayBuffer): Patch {
  const length = new DataView(buffer).getUint32(0, true);
  const { names, ...w } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Window & { names: string[] };
  const [nx, ny] = size(w);
  const stored = new Int16Array(buffer, 4 + length + (length % 2));
  const values = new Map(
    names.map((name, v) => {
      const scale = SCALES[name] ?? 1;
      const data = new Float32Array(nx * ny);
      for (let i = 0; i < data.length; i++) {
        const raw = stored[v * nx * ny + i];
        data[i] = raw === MISSING ? NaN : raw / scale;
      }
      return [name, data] as const;
    }),
  );
  return { ...w, nx, ny, values };
}

/** Le variabili dello stesso riquadro, arrivate in richieste diverse. */
export const joinGroups = (parts: Patch[]): Patch => ({ ...parts[0], values: new Map(parts.flatMap((p) => [...p.values])) });

/** I riquadri vicini (stesso passo) uniti in una sola griglia, così si sfuma anche a cavallo dei bordi. */
export function mergePatches(patches: Patch[]): Patch {
  const step = patches[0].step;
  const x0 = Math.min(...patches.map((p) => p.x0));
  const y0 = Math.min(...patches.map((p) => p.y0));
  const x1 = Math.max(...patches.map((p) => p.x1));
  const y1 = Math.max(...patches.map((p) => p.y1));
  const [nx, ny] = size({ x0, x1, y0, y1, step });
  const values = new Map([...patches[0].values.keys()].map((name) => [name, new Float32Array(nx * ny).fill(NaN)]));
  for (const p of patches) {
    for (const [name, to] of values) {
      const from = p.values.get(name)!;
      for (let j = 0; j < p.ny; j++) to.set(from.subarray(j * p.nx, (j + 1) * p.nx), (j + (p.y0 - y0) / step) * nx + (p.x0 - x0) / step);
    }
  }
  return { x0, x1, y0, y1, step, nx, ny, values };
}

/** Indirizzo del riquadro di un file datato (`…/<modello>/AAAA/MM/GG/HHMMZ/<istante>.om`); null per gli altri modelli. */
export function fieldPath(file: string, cell: string, group: number): string | null {
  const m = new RegExp(`/${FIELD_MODEL}/(\\d{4}/\\d{2}/\\d{2}/\\d{4}Z/\\d{4}-\\d{2}-\\d{2}T\\d{4})\\.om$`).exec(file);
  return m ? `/field/${FIELD_MODEL}/${m[1]}/${cell}/${group}` : null;
}
