/**
 * Versione della resa (evalscript) di Sentinel-2. Fa parte dell'URL delle tessere: se
 * cambia, cache di bordo e browser non servono più le tessere con la resa precedente.
 * Condivisa da Worker e app.
 */
export const S2_RENDER_VERSION = '2';
