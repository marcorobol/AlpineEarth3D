import { imageryById, type ImagerySet, type ImagerySource } from '../config/sources';
import { LruCache } from '../lib/async';
import { HALF, lngLatTo3857 } from '../lib/mercator';
import { tileUrl } from './coverage';
import { fetchMaskedImage } from './whiteMaskProtocol';

/**
 * Anteprime del pannello Livelli: per ogni set, la tessera che contiene il centro della vista, con gli strati
 * del set composti dal basso come sulla mappa. Una tessera per fonte (z13 ≈ 3,4 km di lato a 46° N): le fonti
 * comuni a più set (Sentinel-2, Esri, AGEA) si scaricano una volta sola.
 */
export const PREVIEW_ZOOM = 13;

/** Tessera XYZ che contiene il punto. */
export function tileAt(lng: number, lat: number, z: number): [number, number] {
  const [mx, my] = lngLatTo3857(lng, lat);
  const n = 2 ** z;
  const size = (2 * HALF) / n;
  const clamp = (v: number) => Math.min(n - 1, Math.max(0, Math.floor(v)));
  return [clamp((mx + HALF) / size), clamp((HALF - my) / size)];
}

/** Fonti del set disegnate nell'anteprima, dal basso: quelle che a questo zoom esistono e il cui riquadro contiene il punto. */
export function previewSources(set: ImagerySet, lng: number, lat: number, z = PREVIEW_ZOOM): ImagerySource[] {
  return set.layers
    .map(imageryById)
    .filter((s) => (s.minzoom ?? 0) <= z && z <= s.maxzoom)
    .filter((s) => !s.bounds || (lng >= s.bounds[0] && lng <= s.bounds[2] && lat >= s.bounds[1] && lat <= s.bounds[3]));
}

/** Chiave dell'anteprima: cambia con la tessera e con le fonti (Sentinel-2 del giorno cambia URL con la data). */
export function previewKey(set: ImagerySet, lng: number, lat: number): string {
  const [x, y] = tileAt(lng, lat, PREVIEW_ZOOM);
  return `${set.id}/${x}/${y}/${previewSources(set, lng, lat).map((s) => s.tiles[0]).join('|')}`;
}

const tiles = new LruCache<string, Promise<ImageBitmap | null>>(64);

async function loadBitmap(s: ImagerySource, url: string): Promise<ImageBitmap | null> {
  if (s.whiteNoData) {
    const r = await fetchMaskedImage(url, undefined, fetch, s.blackNoData);
    return r ? createImageBitmap(r.img) : null;
  }
  const res = await fetch(url);
  if (!res.ok) return null; // 404 = fuori copertura: lo strato non contribuisce
  return createImageBitmap(await res.blob());
}

function tile(s: ImagerySource, z: number, x: number, y: number): Promise<ImageBitmap | null> {
  const url = tileUrl(s, z, x, y);
  let p = tiles.get(url);
  if (!p) {
    p = loadBitmap(s, url).catch(() => null);
    tiles.set(url, p);
  }
  return p;
}

/** Disegna l'anteprima del set nel canvas. false se nessuno strato ha immagini nel punto. */
export async function drawSetPreview(canvas: HTMLCanvasElement, set: ImagerySet, lng: number, lat: number): Promise<boolean> {
  const z = PREVIEW_ZOOM;
  const [x, y] = tileAt(lng, lat, z);
  const bitmaps = await Promise.all(previewSources(set, lng, lat, z).map((s) => tile(s, z, x, y)));
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const b of bitmaps) if (b) ctx.drawImage(b, 0, 0, canvas.width, canvas.height);
  return bitmaps.some(Boolean);
}
