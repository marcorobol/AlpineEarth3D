/**
 * Catalogo sorgenti. Ogni voce riporta cosa è stato verificato (e quando) e cosa
 * è soltanto dichiarato dal fornitore. I valori "declared*" NON sono misure della
 * risoluzione effettiva nel renderer. Fonti e prove: SOURCES.md.
 */

export type Bounds = [west: number, south: number, east: number, north: number];

export type VerificationStatus = 'verified' | 'partial' | 'unverified';

export interface SourceBase {
  id: string;
  label: string;
  attribution: string;
  license: string;
  licenseUrl: string;
  /** Risoluzione dichiarata dal fornitore, in metri (non misurata). */
  declaredResolutionM?: number;
  /** Data di acquisizione dichiarata (testo libero: le date esatte dei voli variano). */
  acquisition?: string;
  bounds?: Bounds;
  status: VerificationStatus;
  verifiedOn?: string;
  notes?: string;
}

export interface TerrainSource extends SourceBase {
  kind: 'terrain';
  tiles: string[];
  encoding: 'terrarium' | 'mapbox';
  tileSize: number;
  /** Zoom massimo misurato con richieste reali (oltre: 404). */
  maxzoom: number;
}

export interface ImagerySource extends SourceBase {
  kind: 'imagery';
  tiles: string[];
  tileSize: number;
  minzoom?: number;
  maxzoom: number;
  /** Livello stagionale reale o simulato: qui sempre "real". */
  imageryType: 'real';
  /** Usata come fallback dichiarato dove non c'è ortofoto ufficiale. */
  fallback?: boolean;
  /** Ordine di disegno (più alto = sopra). Default: 0 fallback, 2 ortofoto. */
  drawOrder?: number;
}

export type Source = TerrainSource | ImagerySource;

export const MAPTERHORN: TerrainSource = {
  id: 'mapterhorn',
  kind: 'terrain',
  label: 'Mapterhorn DEM (Terrarium)',
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  encoding: 'terrarium',
  tileSize: 512,
  maxzoom: 15,
  attribution:
    '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a> ' +
    '(sorgenti locali: PAT LiDAR 2014/2018 CC BY 2.5; Prov. BZ DGM 2,5 m CC0; TINITALY CC BY 4.0; Copernicus GLO-30)',
  license: 'Vedi attribution.json (licenza per sorgente)',
  licenseUrl: 'https://download.mapterhorn.com/attribution.json',
  status: 'partial',
  verifiedOn: '2026-12-05',
  notes:
    'Catalogo Mapterhorn: Trentino 5 m, Alto Adige 2,5 m (non 0,5 m). Veneto non elencato: probabile ' +
    'fallback TINITALY 10 m / GLO-30 30 m. Termini d’uso dell’endpoint pubblico non trovati.',
};

export const IMAGERY: ImagerySource[] = [
  {
    id: 'bz-2023',
    kind: 'imagery',
    imageryType: 'real',
    label: 'Ortofoto Alto Adige 2023 (20 cm)',
    tiles: [
      'https://geoservices.buergernetz.bz.it/mapproxy/wmts/p_bz-Orthoimagery:Aerial-2023-RGB/EPSG_3857/{z}/{x}/{y}.png',
    ],
    tileSize: 256,
    maxzoom: 19,
    bounds: [10.3507, 46.175, 12.5246, 47.1414],
    declaredResolutionM: 0.2,
    acquisition: '2023 (date dei singoli voli da verificare)',
    attribution:
      '<a href="https://natur-raum.provinz.bz.it/de/geodienste-nutzen" target="_blank" rel="noopener">Provincia autonoma di Bolzano – Ortofoto 2023</a>',
    license: 'CC0 (dichiarazione generica del portale, da confermare nei metadati del layer)',
    licenseUrl: 'https://natur-raum.provinz.bz.it/de/geodienste-nutzen',
    status: 'verified',
    verifiedOn: '2026-12-05',
  },
  {
    id: 'bz-2020',
    kind: 'imagery',
    imageryType: 'real',
    label: 'Ortofoto Alto Adige 2020',
    tiles: [
      'https://geoservices.buergernetz.bz.it/mapproxy/wmts/p_bz-Orthoimagery:Aerial-2020-RGB/EPSG_3857/{z}/{x}/{y}.png',
    ],
    tileSize: 256,
    maxzoom: 19,
    bounds: [10.3507, 46.175, 12.5246, 47.1414],
    acquisition: '2020 (risoluzione e date da verificare)',
    attribution: 'Provincia autonoma di Bolzano – Ortofoto 2020',
    license: 'CC0 (dichiarazione generica del portale, da confermare)',
    licenseUrl: 'https://natur-raum.provinz.bz.it/de/geodienste-nutzen',
    status: 'partial',
    verifiedOn: '2026-12-05',
    notes: 'Layer presente nel GetCapabilities WMTS; tessere non ispezionate visivamente.',
  },
  {
    id: 'tn-2015',
    kind: 'imagery',
    imageryType: 'real',
    label: 'Ortofoto Trentino 2015 (20 cm)',
    // Proxy (il WMS non invia CORS): Vite in dev/preview, Cloudflare Worker nelle build statiche,
    // vedi src/lib/patUrl.ts + protocollo patmask che toglie il bianco
    // di "nessun dato" dalle tessere di panoramica. Vedi vite.config.ts e src/lib/nodataMask.ts.
    tiles: [
      'patmask:///proxy/pat-wms/ecw-rgb-2015/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ecw-rgb-2015&STYLES=' +
        '&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
    ],
    tileSize: 256,
    maxzoom: 19,
    bounds: [10.4055, 45.626, 12.021, 46.5756],
    declaredResolutionM: 0.2,
    acquisition: 'Voli 2014-2016, prevalente 2015',
    attribution:
      '<a href="https://www.provincia.tn.it/en/News/Insights/Digital-orthophotos-2015" target="_blank" rel="noopener">' +
      'Ortofoto Digitale 2015 - PAT</a>, Ufficio Sistemi Informativi – Servizio Geologico (CC BY 2.5 IT)',
    license: 'CC BY 2.5 Italia',
    licenseUrl: 'https://pctrento.it/PORTALE/OFD2015/licenza_ofd_2015.pdf',
    status: 'verified',
    verifiedOn: '2026-12-05',
    notes:
      'WMS senza CORS: serve un proxy (Vite in dev/preview, Cloudflare Worker su GitHub Pages). Le panoramiche (z≤14) hanno "nessun dato" bianco: ' +
      'filtrato; nevai/ghiacciai estesi sul bordo tessera possono mostrare il layer sottostante.',
    drawOrder: 1,
  },
  {
    id: 's2cloudless-2024',
    kind: 'imagery',
    imageryType: 'real',
    fallback: true,
    label: 'Sentinel-2 cloudless 2024 (10 m, fallback)',
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
    tileSize: 256,
    maxzoom: 15,
    declaredResolutionM: 10,
    acquisition: 'Mosaico annuale 2024 senza nubi (non una singola data)',
    attribution:
      '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH ' +
      '(Contains modified Copernicus Sentinel data 2024)',
    license: 'CC BY-NC-SA 4.0 (uso non commerciale)',
    licenseUrl: 'https://cloudless.eox.at/documentation/license',
    status: 'partial',
    verifiedOn: '2026-12-05',
    notes: 'Licenza dati verificata; termini specifici dell’endpoint WMTS pubblico non trovati.',
  },
];

/** Zona prototipo Sella/Sassolungo (confine BZ/TN/Veneto). */
export const START_VIEW = {
  center: [11.7763, 46.5097] as [number, number],
  zoom: 12.5,
  pitch: 65,
  bearing: -30,
};
