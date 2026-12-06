/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del Cloudflare Worker per il WMS PAT (build statiche, es. GitHub Pages). Vuota: proxy Vite. */
  readonly VITE_PAT_WMS_PROXY?: string;
}
