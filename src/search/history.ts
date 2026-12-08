import type { Place } from '../config/sources';
import type { SearchResult } from './photon';

/**
 * Cronologia dei luoghi cercati: la più recente in cima, senza doppioni, al massimo HISTORY_MAX voci.
 * Resta solo nel localStorage del browser. Alla prima apertura contiene i luoghi del prototipo (PLACES),
 * che scendono man mano che se ne scelgono altri.
 */
export interface HistoryEntry {
  /** "place:<id>" per i luoghi del prototipo, altrimenti nome e coordinate arrotondate. */
  id: string;
  name: string;
  /** Riga secondaria: gruppo e quota, o tipo e territorio del risultato di ricerca. */
  detail: string;
  center: [number, number];
  zoom: number;
  /** Vista scelta, solo per i luoghi del prototipo. */
  pitch?: number;
  bearing?: number;
}

/** Chiave versionata: un formato nuovo userà "-v2" e ripartirà dai luoghi del prototipo. */
export const HISTORY_KEY = 'ae3d-place-history-v1';
export const HISTORY_MAX = 30;

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Inclinazione e direzione solo se ci sono entrambe (vista scelta di un luogo del prototipo). */
const view = (o: { pitch?: unknown; bearing?: unknown }): { pitch?: number; bearing?: number } =>
  num(o.pitch) && num(o.bearing) ? { pitch: o.pitch, bearing: o.bearing } : {};

export const placeDetail = (p: Place): string => (p.summitM ? `${p.group}, ${p.summitM.toLocaleString('it-IT')} m` : p.group);

export function entryFromPlace(p: Place): HistoryEntry {
  return { id: `place:${p.id}`, name: p.name, detail: placeDetail(p), center: [...p.center], zoom: p.zoom, pitch: p.pitch, bearing: p.bearing };
}

export function entryFromResult(r: SearchResult): HistoryEntry {
  // Arrotondamento a ~10 m: lo stesso luogo ritrovato con la ricerca non si duplica.
  const id = `${r.name}|${r.center.map((v) => v.toFixed(4)).join(',')}`;
  return { id, name: r.name, detail: r.detail, center: [...r.center], zoom: r.zoom, ...view(r) };
}

/** Destinazione del volo: il luogo del prototipo aggiornato se esiste ancora, altrimenti la voce salvata. */
export function entryTarget(e: HistoryEntry, places: readonly Place[]): Place | SearchResult {
  const place = e.id.startsWith('place:') ? places.find((p) => `place:${p.id}` === e.id) : undefined;
  if (place) return place;
  return { name: e.name, detail: e.detail, center: [...e.center], zoom: e.zoom, ...view(e) };
}

function validEntry(v: unknown): HistoryEntry | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const c = o.center;
  if (typeof o.id !== 'string' || typeof o.name !== 'string' || typeof o.detail !== 'string') return null;
  if (!Array.isArray(c) || c.length !== 2 || !num(c[0]) || !num(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90 || !num(o.zoom)) return null;
  return { id: o.id, name: o.name, detail: o.detail, center: [c[0], c[1]], zoom: o.zoom, ...view(o) };
}

/** Voci valide dal testo salvato; null se manca o non è leggibile (si riparte dai luoghi del prototipo). */
export function parseHistory(raw: string | null): HistoryEntry[] | null {
  if (raw === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const out: HistoryEntry[] = [];
  for (const v of data) {
    const e = validEntry(v);
    if (e && !out.some((x) => x.id === e.id)) out.push(e);
  }
  return out;
}

export class PlaceHistory {
  private list: HistoryEntry[];

  /** `storage` null o inaccessibile (navigazione privata, blocchi): la cronologia vale solo per la sessione. */
  constructor(
    private readonly storage: KeyValueStorage | null,
    seed: readonly HistoryEntry[],
    private readonly max = HISTORY_MAX,
  ) {
    let raw: string | null;
    try {
      raw = storage?.getItem(HISTORY_KEY) ?? null;
    } catch {
      raw = null;
    }
    // Una lista vuota salvata è una scelta (voci tutte rimosse): non si riempie di nuovo.
    this.list = (parseHistory(raw) ?? seed.map((e) => ({ ...e }))).slice(0, max);
  }

  entries(): readonly HistoryEntry[] {
    return this.list;
  }

  /** Aggiunge in cima; se c'era già, la sposta in cima con i dati nuovi. */
  add(e: HistoryEntry): void {
    this.list = [e, ...this.list.filter((x) => x.id !== e.id)].slice(0, this.max);
    this.save();
  }

  remove(id: string): void {
    this.list = this.list.filter((x) => x.id !== id);
    this.save();
  }

  private save(): void {
    try {
      this.storage?.setItem(HISTORY_KEY, JSON.stringify(this.list));
    } catch {
      // Spazio pieno o storage bloccato: la cronologia resta in memoria.
    }
  }
}
