/**
 * Conversione tra la camera di MapLibre (hash `#zoom/lat/lng/bearing/pitch`, centro a terra)
 * e una camera "orbitale" (bersaglio, rotta, beccheggio, distanza) usabile in CesiumJS.
 * Funzioni pure, testate.
 */
export const MAPLIBRE_FOV_DEG = 36.8699; // fov verticale predefinito di MapLibre (2·atan(0,75)·180/π)
const CIRCUMFERENCE = 40075016.686;

export interface MapLibreView {
  zoom: number;
  lat: number;
  lng: number;
  bearing: number;
  pitch: number;
}

export function parseMapLibreHash(hash: string): MapLibreView | null {
  const p = hash.replace(/^#/, '').split('/').map(Number);
  if (p.length < 3 || p.slice(0, 3).some((v) => !Number.isFinite(v))) return null;
  return { zoom: p[0], lat: p[1], lng: p[2], bearing: p[3] || 0, pitch: p[4] || 0 };
}

export const formatMapLibreHash = (v: MapLibreView): string =>
  `#${v.zoom.toFixed(2)}/${v.lat.toFixed(5)}/${v.lng.toFixed(5)}/${Math.round(v.bearing)}/${Math.round(v.pitch)}`;

/** Distanza camera–centro (m) che MapLibre usa a questo zoom, per una vista alta `heightPx`. */
export function maplibreRange(zoom: number, lat: number, heightPx: number, fovDeg = MAPLIBRE_FOV_DEG): number {
  const mpp = (CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
  return (0.5 * heightPx * mpp) / Math.tan((fovDeg * Math.PI) / 360);
}

/** Inverso di maplibreRange. */
export function maplibreZoom(range: number, lat: number, heightPx: number, fovDeg = MAPLIBRE_FOV_DEG): number {
  const mpp = (range * Math.tan((fovDeg * Math.PI) / 360)) / (0.5 * heightPx);
  return Math.log2((CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180)) / (512 * mpp));
}

/** FOV orizzontale (gradi) dato quello verticale e il rapporto larghezza/altezza. */
export const horizontalFov = (vDeg: number, aspect: number): number =>
  (2 * Math.atan(Math.tan((vDeg * Math.PI) / 360) * aspect) * 180) / Math.PI;
