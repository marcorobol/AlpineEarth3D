/** Funzioni geografiche pure (testabili senza browser). */

const EARTH_CIRCUMFERENCE_M = 40075016.686;

/**
 * Passo a terra (m) di un pixel di una tessera Web Mercator al livello z.
 * È la spaziatura della griglia della tessera, NON la risoluzione effettiva del dato:
 * se la sorgente è a 5 m, tessere più fini sono interpolate.
 */
export function tilePixelSizeM(z: number, tileSize: number, latDeg: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((latDeg * Math.PI) / 180)) / (2 ** z * tileSize);
}

/** Coordinate di tessera XYZ che contiene il punto. */
export function lonLatToTile(lon: number, lat: number, z: number): { x: number; y: number; z: number } {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n);
  return { x: Math.min(Math.max(x, 0), n - 1), y: Math.min(Math.max(y, 0), n - 1), z };
}

/** Decodifica Terrarium: quota (m) da un pixel RGB. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function inBounds(lon: number, lat: number, b: [number, number, number, number]): boolean {
  return lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
}

/**
 * Livello di dettaglio del DEM effettivamente richiesto dal renderer allo zoom
 * della mappa. MapLibre usa tessere raster-dem di `tileSize` px: allo zoom mappa z
 * (riferito a tessere 512) carica livello ~floor(z) limitato a maxzoom.
 */
export function demLevelForZoom(mapZoom: number, maxzoom: number): number {
  return Math.max(0, Math.min(Math.floor(mapZoom), maxzoom));
}
