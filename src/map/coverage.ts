import type { ImagerySource } from '../config/sources';
import { LruCache } from '../lib/async';
import { lngLatTo3857, tileBounds3857 } from '../lib/mercator';
import { resolvePatUrl } from '../lib/patUrl';
import { fetchMaskedImage } from './whiteMaskProtocol';

/**
 * Quale fonte copre davvero un punto: legge il canale alfa del pixel nella tessera
 * (le fonti provinciali sono trasparenti fuori copertura). Le tessere usate sono
 * quelle che il browser ha già in cache nella maggior parte dei casi.
 */
const pixelCache = new LruCache<string, Promise<ImageData | null>>(48);

export function tileUrl(s: ImagerySource, z: number, x: number, y: number): string {
  const b = tileBounds3857(z, x, y);
  const t = s.tiles[0];
  // WMS PAT: stesso proxy delle tessere disegnate (Vite in locale, Cloudflare Worker su Pages).
  const tpl = t.startsWith('patmask://')
    ? decodeURI(resolvePatUrl(t.slice('patmask://'.length), location.origin, import.meta.env.VITE_PAT_WMS_PROXY).href)
    : t;
  return tpl
    .replace('{z}', `${z}`)
    .replace('{x}', `${x}`)
    .replace('{y}', `${y}`)
    .replace('{bbox-epsg-3857}', `${b.minX},${b.minY},${b.maxX},${b.maxY}`);
}

async function loadTile(url: string, whiteNoData = false, black = false): Promise<ImageData | null> {
  if (whiteNoData) return (await fetchMaskedImage(url, undefined, fetch, black))?.img ?? null; // 404 = fuori copertura
  const res = await fetch(url);
  if (!res.ok) return null;
  const bmp = await createImageBitmap(await res.blob());
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height);
}

export async function covers(s: ImagerySource, lng: number, lat: number): Promise<boolean> {
  if (s.bounds && (lng < s.bounds[0] || lng > s.bounds[2] || lat < s.bounds[1] || lat > s.bounds[3])) return false;
  if (s.fallback) return true;
  // z15: le tessere PAT a questo livello sono pulite (nessun bianco di "nessun dato").
  const z = Math.min(15, s.maxzoom);
  const [mx, my] = lngLatTo3857(lng, lat);
  const span = (tileBounds3857(z, 0, 0).maxX - tileBounds3857(z, 0, 0).minX);
  const x = Math.floor((mx + span * 2 ** (z - 1)) / span);
  const y = Math.floor((span * 2 ** (z - 1) - my) / span);
  const url = tileUrl(s, z, x, y);
  let p = pixelCache.get(url);
  if (!p) {
    p = loadTile(url, s.whiteNoData, s.blackNoData).catch(() => null);
    pixelCache.set(url, p);
  }
  const img = await p;
  if (!img) return false;
  const b = tileBounds3857(z, x, y);
  const i = Math.min(img.width - 1, Math.floor(((mx - b.minX) / span) * img.width));
  const j = Math.min(img.height - 1, Math.floor(((b.maxY - my) / span) * img.height));
  return img.data[(j * img.width + i) * 4 + 3] > 0;
}

/**
 * La fonte è disegnata a questo zoom della mappa? Le tessere da 256 px si caricano un livello sopra,
 * come fa MapLibre (stessa regola di src/map/credits.ts).
 */
export function drawnAtZoom(s: Pick<ImagerySource, 'minzoom' | 'tileSize'>, zoom: number): boolean {
  return s.minzoom === undefined || zoom + (s.tileSize <= 256 ? 1 : 0) >= s.minzoom;
}

/** Prima fonte (dall'alto) che copre il punto. */
export async function topCoveringSource(stackTopFirst: ImagerySource[], lng: number, lat: number): Promise<ImagerySource | null> {
  for (const s of stackTopFirst) if (await covers(s, lng, lat)) return s;
  return null;
}
