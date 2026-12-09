import { addProtocol } from 'maplibre-gl';
import { bboxWidthFromUrl, maskConnectedNearWhite, maskFlatNearWhite, PAT_MASK_MIN_TILE_M } from '../lib/nodataMask';
import { resolvePatUrl } from '../lib/patUrl';

/**
 * Prefisso URL: `patmask:///proxy/pat-wms/...` → richiesta al proxy (Vite same-origin, oppure
 * Cloudflare Worker se `VITE_PAT_WMS_PROXY` è definita al build) + filtro "nessun dato".
 */
export const PAT_PROTOCOL = 'patmask';

/**
 * Tessera PAT con il bianco di "nessun dato" reso trasparente. `img` è null se l'URL non dichiara la larghezza
 * (nessun filtro): allora `blob` è la risposta così com'è.
 */
export async function fetchPatImage(
  path: string,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<{ blob: Blob; img: ImageData | null; cleared: number }> {
  const res = await fetchFn(resolvePatUrl(path, window.location.origin, import.meta.env.VITE_PAT_WMS_PROXY).href, { signal });
  if (!res.ok) throw new Error(`PAT WMS ${res.status}`);
  const blob = await res.blob();
  const width = bboxWidthFromUrl(path);
  if (width === null) return { blob, img: null, cleared: 0 };
  const bmp = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  // Panoramiche: bianco sfumato dal ricampionamento. Piena risoluzione: solo riempimento piatto
  // (fuori dal confine provinciale, es. Pordoi), così neve e calcare restano.
  const cleared =
    width >= PAT_MASK_MIN_TILE_M ? maskConnectedNearWhite(img.data, img.width, img.height) : maskFlatNearWhite(img.data, img.width, img.height);
  return { blob, img, cleared };
}

let registered = false;

export function registerPatProtocol(): void {
  if (registered) return;
  registered = true;
  addProtocol(PAT_PROTOCOL, async (params, abort) => {
    const r = await fetchPatImage(params.url.replace(`${PAT_PROTOCOL}://`, ''), abort.signal);
    if (!r.img || r.cleared === 0) return { data: await r.blob.arrayBuffer() };
    const canvas = new OffscreenCanvas(r.img.width, r.img.height);
    canvas.getContext('2d')!.putImageData(r.img, 0, 0);
    return { data: await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer() };
  });
}
