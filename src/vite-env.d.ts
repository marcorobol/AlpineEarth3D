/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del Cloudflare Worker per il WMS PAT (build statiche, es. GitHub Pages). Vuota: proxy Vite. */
  readonly VITE_PAT_WMS_PROXY?: string;
  /** Token Cesium ion (solo vista Cesium, solo sviluppo locale: mai nel repository né nella build pubblicata). */
  readonly VITE_CESIUM_ION_TOKEN?: string;
  /** Archivio dei sentieri OSM alternativo (sviluppo), es. /@fs/…/osm-trails.pmtiles. */
  readonly VITE_OSM_TRAILS_URL?: string;
  /** Archivio delle tracce skitour.fr alternativo (sviluppo), es. /local-dem/skitour-topos.pmtiles. */
  readonly VITE_SKITOUR_FR_URL?: string;
  /** GeoJSON dei nomi delle creste alternativo (sviluppo), es. /local-dem/ridges-alps.geojson. */
  readonly VITE_RIDGES_URL?: string;
  readonly VITE_C2C_SKITOURS_URL?: string;
  /** Archivio degli itinerari di alpinismo Camptocamp alternativo (sviluppo), es. /local-dem/c2c-alpine.pmtiles. */
  readonly VITE_C2C_ALPINE_URL?: string;
  /** Base degli archivi DEM PMTiles invece del Worker (sviluppo), es. /local-dem. */
  readonly VITE_DEM_ARCHIVE_URL?: string;
  /** 'off' nelle build statiche: le tessere locali Trentino (data/tiles) esistono solo con dev/preview. */
  readonly VITE_LOCAL_DEM?: string;
  /** Chiave ArcGIS Location Platform per Esri World Imagery (facoltativa). */
  readonly VITE_ESRI_API_KEY?: string;
}

/** Versione di package.json e commit della build (vite.config.ts). */
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
/** Indirizzo GitHub del repository (vuoto se non noto). */
declare const __APP_REPO__: string;
