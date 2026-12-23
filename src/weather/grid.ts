/** Griglia di celle della pioggia e del vento sulla vista: pura geometria, senza mappa. */
export const GRID_N = 10;
const CELL_STEPS = [1000, 2000, 4000, 8000, 16000];

/** Lato della cella (m): la griglia copre circa la larghezza della vista, mai sotto 1 km (maglia dei modelli: 1–2 km). */
export function cellSize(zoom: number, lat: number, widthPx: number, n = GRID_N): number {
  const viewM = ((widthPx * 40_075_016.7) / (512 * 2 ** zoom)) * Math.cos((lat * Math.PI) / 180);
  return CELL_STEPS.find((c) => c * n >= viewM) ?? CELL_STEPS[CELL_STEPS.length - 1];
}

/** Centri delle celle, da nord a sud e da ovest a est. */
export function cellCentres(lng: number, lat: number, n: number, cellM: number): { lng: number; lat: number }[] {
  const dLat = cellM / 111_320;
  const dLng = cellM / (111_320 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: n * n }, (_, k) => ({
    lng: lng + ((k % n) - (n - 1) / 2) * dLng,
    lat: lat - (Math.floor(k / n) - (n - 1) / 2) * dLat,
  }));
}

/** La griglia va richiesta di nuovo: cambiata la cella, o il centro si è spostato di oltre due celle. */
export function needsGrid(prev: { lng: number; lat: number; cellM: number } | null, lng: number, lat: number, cellM: number): boolean {
  if (!prev || prev.cellM !== cellM) return true;
  const dx = (lng - prev.lng) * 111_320 * Math.cos((lat * Math.PI) / 180);
  const dy = (lat - prev.lat) * 111_320;
  return Math.hypot(dx, dy) > 2 * cellM;
}
