import { addProtocol } from 'maplibre-gl';
import { bboxWidthFromUrl, maskConnectedNearWhite, maskFlatNearWhite, PAT_MASK_MIN_TILE_M } from '../lib/nodataMask';
import { resolvePatUrl } from '../lib/patUrl';

/**
 * Prefisso URL: `patmask:///proxy/pat-wms/...` → richiesta al proxy (Vite same-origin, oppure
 * Cloudflare Worker se `VITE_PAT_WMS_PROXY` è definita al build) + filtro "nessun dato".
 */
export const PAT_PROTOCOL = 'patmask';

let registered = false;

export function registerPatProtocol(): void {
  if (registered) return;
  registered = true;
  addProtocol(PAT_PROTOCOL, async (params, abort) => {
    const path = params.url.replace(`${PAT_PROTOCOL}://`, '');
    const res = await fetch(resolvePatUrl(path, window.location.origin, import.meta.env.VITE_PAT_WMS_PROXY), { signal: abort.signal });
    if (!res.ok) throw new Error(`PAT WMS ${res.status}`);
    const blob = await res.blob();
    const width = bboxWidthFromUrl(path);
    if (width === null) return { data: await blob.arrayBuffer() };

    const bmp = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    // Panoramiche: bianco sfumato dal ricampionamento. Piena risoluzione: solo riempimento piatto
    // (fuori dal confine provinciale, es. Pordoi), così neve e calcare restano.
    const cleared =
      width >= PAT_MASK_MIN_TILE_M ? maskConnectedNearWhite(img.data, bmp.width, bmp.height) : maskFlatNearWhite(img.data, bmp.width, bmp.height);
    if (cleared === 0) return { data: await blob.arrayBuffer() };
    ctx.putImageData(img, 0, 0);
    const out = await canvas.convertToBlob({ type: 'image/png' });
    return { data: await out.arrayBuffer() };
  });
}
