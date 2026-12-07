/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del Cloudflare Worker per il WMS PAT (build statiche, es. GitHub Pages). Vuota: proxy Vite. */
  readonly VITE_PAT_WMS_PROXY?: string;
  /** 'off' nelle build statiche: le tessere locali Trentino (data/tiles) esistono solo con dev/preview. */
  readonly VITE_LOCAL_DEM?: string;
  /** Chiave ArcGIS Location Platform per le immagini Esri delle Lyngen (facoltativa). */
  readonly VITE_ESRI_API_KEY?: string;
}
