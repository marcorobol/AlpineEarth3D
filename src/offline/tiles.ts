/**
 * "Scarica questa zona": calcoli puri sulle tessere (area, livelli, URL). Nessuna rete qui.
 */

/** Riquadro [ovest, sud, est, nord] in gradi. */
export type LngLatBox = [number, number, number, number];

/** Una fonte da scaricare: modello di URL (`url`) o terreno HD calcolato nel browser (`hd`). */
export interface DownloadSource {
  /** Id della sorgente nello stile (o nome della fonte aggiunta). */
  id: string;
  kind: 'url' | 'hd' | 'cascade';
  /** Modello con {z}/{x}/{y} o {bbox-epsg-3857}; per `hd` il nome del protocollo; per `cascade` l'URL cascade://. */
  template: string;
  minzoom: number;
  maxzoom: number;
  /** Lato della tessera in pixel: le tessere da 256 px servono un livello più in alto di quelle da 512. */
  tileSize: number;
  bounds?: LngLatBox;
}

export interface TileJob {
  source: DownloadSource;
  z: number;
  x: number;
  y: number;
}

/** Livello più basso scaricato: sotto, l'area intera sta in pochissime tessere già viste. */
export const MIN_DOWNLOAD_ZOOM = 8;
/** Tetto per un singolo download (riguardo per i servizi pubblici e per lo spazio del browser). */
export const MAX_DOWNLOAD_TILES = 20_000;

/**
 * Limiti per singolo download chiesti da alcuni server. OpenFreeMap (https://openfreemap.org/tos/, verificato
 * 2026-12-09): download offline avviati dall'utente al più 3.000 tessere e 50 MB ciascuno, al più 4 richieste in
 * parallelo. Il terzo requisito, uno User-Agent unico, il browser non permette di impostarlo.
 */
export interface HostLimit {
  maxTiles: number;
  maxBytes: number;
  maxParallel: number;
}
export const HOST_LIMITS: Record<string, HostLimit> = {
  'tiles.openfreemap.org': { maxTiles: 3000, maxBytes: 50_000_000, maxParallel: 4 },
};
/** Quota della stima di peso usata nel piano: margine perché il peso medio è stimato. */
export const PLAN_BYTES_SHARE = 0.8;

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/**
 * Livello massimo con cui la fonte resta nel limite del suo server (tessere e peso stimato, tolte `reserved`
 * richieste già previste verso lo stesso server, es. i caratteri). `null` se non ci sta nemmeno il livello più basso.
 */
export function cappedMaxZoom(src: DownloadSource, box: LngLatBox, mapZoom: number, avgBytes: number, limit: HostLimit, reserved = 0): number | null {
  const [z0, z1] = zoomsFor(src, mapZoom);
  for (let top = z1; top >= z0; top--) {
    const n = countTiles({ ...src, maxzoom: top }, box, mapZoom);
    if (n + reserved <= limit.maxTiles && n * avgBytes <= limit.maxBytes * PLAN_BYTES_SHARE) return top;
  }
  return null;
}

const clampLat = (lat: number) => Math.max(-85.05112878, Math.min(85.05112878, lat));

export function lngLatToTile(lng: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const r = (clampLat(lat) * Math.PI) / 180;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

export interface TileRange {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export function tileRange(box: LngLatBox, z: number): TileRange {
  const [x0, y0] = lngLatToTile(box[0], box[3], z);
  const [x1, y1] = lngLatToTile(box[2], box[1], z);
  return { x0, x1, y0, y1 };
}

export function intersectBox(a: LngLatBox, b?: LngLatBox): LngLatBox | null {
  if (!b) return a;
  const r: LngLatBox = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return r[0] < r[2] && r[1] < r[3] ? r : null;
}

/**
 * Area di "questa zona": ciò che lo schermo mostrerebbe guardando dall'alto allo stesso zoom,
 * allargato di `scale` per includere un po' di contorno (con la vista inclinata si vede anche oltre).
 * Usa i pixel di MapLibre (mondo di 512 × 2^zoom px).
 */
export function viewFootprint(center: [number, number], zoom: number, widthPx: number, heightPx: number, scale = 1.5): LngLatBox {
  const world = 512 * 2 ** zoom;
  const cx = ((center[0] + 180) / 360) * world;
  const r = (clampLat(center[1]) * Math.PI) / 180;
  const cy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * world;
  const hw = (widthPx * scale) / 2;
  const hh = (heightPx * scale) / 2;
  const lng = (px: number) => (px / world) * 360 - 180;
  const lat = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / world))) * 180) / Math.PI;
  return [lng(cx - hw), lat(Math.min(world, cy + hh)), lng(cx + hw), lat(Math.max(0, cy - hh))];
}

/** Livelli da scaricare per una fonte, perché la mappa a zoom `mapZoom` sia completa. */
export function zoomsFor(src: DownloadSource, mapZoom: number): [number, number] {
  const top = Math.min(src.maxzoom, mapZoom + (src.tileSize <= 256 ? 1 : 0));
  return [Math.max(src.minzoom, MIN_DOWNLOAD_ZOOM), top];
}

/** Numero di tessere per fonte (senza costruire l'elenco). */
export function countTiles(src: DownloadSource, box: LngLatBox, mapZoom: number): number {
  const area = intersectBox(box, src.bounds);
  if (!area) return 0;
  const [z0, z1] = zoomsFor(src, mapZoom);
  let n = 0;
  for (let z = z0; z <= z1; z++) {
    const r = tileRange(area, z);
    n += (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
  }
  return n;
}

/** Tessere da scaricare, dai livelli bassi agli alti (così un'interruzione lascia comunque una base). */
export function* tileJobs(sources: DownloadSource[], box: LngLatBox, mapZoom: number): Generator<TileJob> {
  const top = Math.max(...sources.map((s) => zoomsFor(s, mapZoom)[1]), 0);
  for (let z = MIN_DOWNLOAD_ZOOM; z <= top; z++) {
    const ranges: { source: DownloadSource; r: ReturnType<typeof tileRange> }[] = [];
    for (const source of sources) {
      const area = intersectBox(box, source.bounds);
      const [z0, z1] = zoomsFor(source, mapZoom);
      if (area && z >= z0 && z <= z1) ranges.push({ source, r: tileRange(area, z) });
    }
    if (!ranges.length) continue;
    // Tessera per tessera, tutte le fonti di fila: le foto a cascata trovano in cache quelle delle fonti sopra.
    const y0 = Math.min(...ranges.map((e) => e.r.y0));
    const y1 = Math.max(...ranges.map((e) => e.r.y1));
    const x0 = Math.min(...ranges.map((e) => e.r.x0));
    const x1 = Math.max(...ranges.map((e) => e.r.x1));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        for (const { source, r } of ranges) if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) yield { source, z, x, y };
  }
}

/**
 * `{bbox-epsg-3857}` con le stesse operazioni di MapLibre 6 (`getTileBBox` in tile_id.ts): l'URL
 * deve coincidere carattere per carattere con quello che chiede la mappa, o la copia salvata non
 * verrebbe mai trovata.
 */
function bbox3857(x: number, y: number, z: number): string {
  const tilesAtZoom = Math.pow(2, z);
  const extent0 = 2 * Math.PI * 6378137;
  const tileExtent = extent0 / tilesAtZoom;
  const gridMinX = -Math.PI * 6378137;
  const gridMaxY = Math.PI * 6378137;
  const gridMinY = gridMaxY - extent0;
  const rowFromBottom = tilesAtZoom - y - 1;
  return `${gridMinX + x * tileExtent},${gridMinY + rowFromBottom * tileExtent},${gridMinX + (x + 1) * tileExtent},${gridMinY + (rowFromBottom + 1) * tileExtent}`;
}

/** URL della tessera dal modello ({z}, {x}, {y}, {bbox-epsg-3857}), come lo costruisce MapLibre. */
export function expandTemplate(tpl: string, z: number, x: number, y: number): string {
  return tpl
    .replace(/\{z\}/g, String(z))
    .replace(/\{x\}/g, String(x))
    .replace(/\{y\}/g, String(y))
    .replace(/\{bbox-epsg-3857\}/g, () => bbox3857(x, y, z));
}
