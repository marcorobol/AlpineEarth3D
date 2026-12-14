import { addProtocol } from 'maplibre-gl';
import { maskFlatNearWhite } from '../lib/nodataMask';

/**
 * `whitemask://https://…`: scarica la tessera e rende trasparente il bianco piatto con cui
 * alcuni servizi (SWISSIMAGE, Baviera) riempiono le zone fuori copertura, così sotto si vede
 * la fonte successiva. Neve e calcare non sono piatti al pixel e restano.
 */
export const WHITE_MASK_PROTOCOL = 'whitemask';

/**
 * Pixel RGBA con il bianco piatto (o, con `black`, il nero piatto) di "nessun dato" già reso trasparente.
 * null se la tessera non esiste (404, anche senza CORS): è "fuori copertura". Errore per gli altri stati HTTP.
 */
export async function fetchMaskedImage(
  url: string,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
  black = false,
): Promise<{ img: ImageData; cleared: number; blob: Blob } | null> {
  let res: Response;
  try {
    res = await fetchFn(url, { signal });
  } catch (err) {
    // basemap.at risponde 404 senza intestazioni CORS: il browser lo vede come errore di rete.
    // Lo trattiamo come "fuori copertura" (limite: un vero guasto di rete passa inosservato).
    if (signal?.aborted) throw err;
    return null;
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  return { img, cleared: maskFlatNearWhite(img.data, bmp.width, bmp.height, { black }), blob };
}

let empty: Promise<ArrayBuffer> | null = null;
/** Tessera 1×1 trasparente per le zone fuori copertura (MapLibre la stira sulla tessera). */
export function emptyTile(): Promise<ArrayBuffer> {
  if (!empty) {
    const c = new OffscreenCanvas(1, 1);
    c.getContext('2d')!.clearRect(0, 0, 1, 1); // senza contesto convertToBlob fallisce
    empty = c.convertToBlob({ type: 'image/png' }).then((b) => b.arrayBuffer());
  }
  return empty;
}

let registered = false;

export function registerWhiteMaskProtocol(): void {
  if (registered) return;
  registered = true;
  addProtocol(WHITE_MASK_PROTOCOL, async (params, abort) => {
    const url = params.url.slice(`${WHITE_MASK_PROTOCOL}://`.length);
    const r = await fetchMaskedImage(url, abort.signal);
    if (!r) return { data: await emptyTile() };
    if (r.cleared === 0) return { data: await r.blob.arrayBuffer() };
    const c = new OffscreenCanvas(r.img.width, r.img.height);
    c.getContext('2d')!.putImageData(r.img, 0, 0);
    return { data: await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer() };
  });
}
