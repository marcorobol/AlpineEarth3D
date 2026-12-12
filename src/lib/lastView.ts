/** Ultima inquadratura della mappa, per riaprire l'app dove si era rimasti (solo nel browser, mai inviata). */
export interface CameraView {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export const LAST_VIEW_KEY = 'ae3d-last-view';

/** Legge il valore salvato: null se assente o non valido (campi mancanti, fuori intervallo). */
export function parseLastView(raw: string | null): CameraView | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CameraView>;
    const [lng, lat] = v.center ?? [];
    const ok = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
    if (!ok(lng, -180, 180) || !ok(lat, -90, 90) || !ok(v.zoom, 0, 24) || !ok(v.pitch, 0, 85) || !ok(v.bearing, -360, 360)) return null;
    return { center: [lng, lat], zoom: v.zoom, pitch: v.pitch, bearing: v.bearing };
  } catch {
    return null;
  }
}
