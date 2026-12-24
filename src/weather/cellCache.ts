import type { Hourly } from './openMeteo';

/** Previsioni per cella già scaricate: in memoria e nel browser, così spostarsi o ricaricare non le richiede di nuovo. */
export const CELL_TTL_MS = 60 * 60_000;
const MAX_CELLS = 400;
const KEY = 'ae3d-weather-cells-v1';

type Entry = { at: number; data: Hourly };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class CellCache {
  private cells = new Map<string, Entry>();

  constructor(
    private readonly store: Store | null,
    private readonly now: () => number = () => Date.now(),
  ) {
    try {
      const saved = JSON.parse(store?.getItem(KEY) ?? '[]') as [string, Entry][];
      this.cells = new Map(saved.filter(([, e]) => this.now() - e.at < CELL_TTL_MS));
    } catch {
      // Copia illeggibile: si riparte vuoti.
    }
  }

  get(key: string): Hourly | undefined {
    const e = this.cells.get(key);
    return e && this.now() - e.at < CELL_TTL_MS ? e.data : undefined;
  }

  put(entries: [string, Hourly][]): void {
    for (const [k, data] of entries) {
      this.cells.delete(k);
      this.cells.set(k, { at: this.now(), data });
    }
    for (const k of [...this.cells.keys()].slice(0, Math.max(0, this.cells.size - MAX_CELLS))) this.cells.delete(k);
    try {
      this.store?.setItem(KEY, JSON.stringify([...this.cells]));
    } catch {
      // Spazio finito: resta la copia in memoria.
    }
  }
}
