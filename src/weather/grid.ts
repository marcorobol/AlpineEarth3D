/** Griglia di celle della pioggia e del vento sulla vista: pura geometria, senza mappa. */
/** 64 celle: ogni cella nuova è una chiamata delle 10.000 al giorno. */
export const GRID_N = 8;
// Non sotto i 2 km: è la maglia dei modelli, celle più fitte costerebbero chiamate senza dire di più.
const CELL_STEPS = [2000, 4000, 8000, 16000];

/** Lato della cella (m): la griglia copre circa la larghezza della vista, mai sotto 1 km (maglia dei modelli: 1–2 km). */
export function cellSize(zoom: number, lat: number, widthPx: number, n = GRID_N): number {
  const viewM = ((widthPx * 40_075_016.7) / (512 * 2 ** zoom)) * Math.cos((lat * Math.PI) / 180);
  return CELL_STEPS.find((c) => c * n >= viewM) ?? CELL_STEPS[CELL_STEPS.length - 1];
}

export interface Cell {
  lng: number;
  lat: number;
  /** Posizione sul reticolo fisso: la stessa cella ha la stessa chiave da qualunque vista. */
  key: string;
}

/**
 * Celle del reticolo fisso (non centrato sulla vista) attorno al punto, da nord a sud e da ovest a est, e centro della
 * griglia. La larghezza in longitudine è riferita al grado intero di latitudine, così il reticolo non si sposta.
 */
export function gridCells(lng: number, lat: number, n: number, cellM: number): { lng: number; lat: number; cells: Cell[] } {
  const dLat = cellM / 111_320;
  const dLng = cellM / (111_320 * Math.cos((Math.round(lat) * Math.PI) / 180));
  const x0 = Math.round(lng / dLng - n / 2);
  const y0 = Math.round(lat / dLat - n / 2);
  const cells = Array.from({ length: n * n }, (_, k) => {
    const x = x0 + (k % n);
    const y = y0 + n - 1 - Math.floor(k / n);
    return { lng: (x + 0.5) * dLng, lat: (y + 0.5) * dLat, key: `${cellM}/${Math.round(lat)}/${x}/${y}` };
  });
  return { lng: (x0 + n / 2) * dLng, lat: (y0 + n / 2) * dLat, cells };
}

/** La griglia va richiesta di nuovo: cambiata la cella, o il centro si è spostato di oltre due celle. */
export function needsGrid(prev: { lng: number; lat: number; cellM: number } | null, lng: number, lat: number, cellM: number): boolean {
  if (!prev || prev.cellM !== cellM) return true;
  const dx = (lng - prev.lng) * 111_320 * Math.cos((lat * Math.PI) / 180);
  const dy = (lat - prev.lat) * 111_320;
  return Math.hypot(dx, dy) > 2 * cellM;
}
