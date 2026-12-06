/** Prefisso dei percorsi WMS PAT nel catalogo sorgenti (proxy Vite in dev/preview). */
export const PAT_LOCAL_PREFIX = '/proxy/pat-wms';

/**
 * Risolve l'URL reale di una tessera PAT. Con `proxyBase` (URL del Cloudflare Worker,
 * da `VITE_PAT_WMS_PROXY`) il prefisso locale è sostituito; altrimenti la richiesta
 * resta same-origin e passa dal proxy di Vite.
 */
export function resolvePatUrl(path: string, origin: string, proxyBase?: string): URL {
  const base = proxyBase?.trim().replace(/\/+$/, '');
  // `base` può essere relativo (es. "/cf-worker", proxy di sviluppo): si risolve sull'origine della pagina.
  if (base && path.startsWith(PAT_LOCAL_PREFIX)) return new URL(base + path.slice(PAT_LOCAL_PREFIX.length), origin);
  return new URL(path, origin);
}
