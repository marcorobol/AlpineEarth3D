/**
 * Catalogo sorgenti. Ogni voce distingue ciò che è verificato (e quando) da ciò che
 * è soltanto dichiarato dal fornitore. Le risoluzioni sono quelle DICHIARATE, non
 * misurate nel renderer. Prove e link: SOURCES.md.
 */
import { fmtDate, s2TileTemplate, seasonForDate } from '../lib/s2';
import { S2_REGION } from '../../worker/s2Region';

export type Bounds = [west: number, south: number, east: number, north: number];
export type VerificationStatus = 'verified' | 'partial' | 'unverified';

/** Stagione dell'acquisizione, solo se documentata dal fornitore. */
export type Season = 'estate-autunno' | 'inverno' | 'primavera' | 'annuale' | 'non-nota';

interface SourceBase {
  id: string;
  label: string;
  provider: string;
  attribution: string;
  license: string;
  licenseUrl: string;
  /** Risoluzione dichiarata (m). */
  resolutionM?: number;
  /** Data o periodo di acquisizione, come dichiarato. */
  date?: string;
  bounds?: Bounds;
  status: VerificationStatus;
  verifiedOn: string;
  notes?: string;
}

export interface TerrainSource extends SourceBase {
  tiles: string[];
  encoding: 'terrarium';
  tileSize: number;
  maxzoom: number;
}

export interface ImagerySource extends SourceBase {
  tiles: string[];
  tileSize: number;
  maxzoom: number;
  season: Season;
  /** Usata come fallback dichiarato dove manca l'ortofoto ufficiale. */
  fallback?: boolean;
  /**
   * Fuori copertura il servizio restituisce tessere bianche opache: il protocollo
   * `whitemask://` (src/map/whiteMaskProtocol.ts) rende trasparente il bianco piatto.
   */
  whiteNoData?: boolean;
  /** Come `whiteNoData`, ma il riempimento è nero piatto (WMS IRDAT Friuli Venezia Giulia). Si usa insieme a `whiteNoData`. */
  blackNoData?: boolean;
  /**
   * Primo livello usato. Sotto, alcuni servizi mostrano immagini anche fuori dal proprio paese
   * (panoramiche satellitari) che coprirebbero le fonti sottostanti.
   */
  minzoom?: number;
  /**
   * Livelli da risalire quando una tessera risponde 404: si mostra l'antenata ingrandita (src/map/cascade.ts).
   * Per i servizi il cui livello massimo cambia da zona a zona (Esri).
   */
  parentFallback?: number;
}

// ---------------------------------------------------------------- terreno

export const MAPTERHORN: TerrainSource = {
  id: 'mapterhorn',
  label: 'Mapterhorn',
  provider: 'Mapterhorn (mosaico di DEM pubblici)',
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  encoding: 'terrarium',
  tileSize: 512,
  maxzoom: 15,
  attribution:
    '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a> ' +
    '(PAT LiDAR 2014/2018 CC BY 2.5; Prov. BZ DGM 2,5 m CC0; TINITALY CC BY 4.0; Copernicus GLO-30)',
  license: 'Licenza per sorgente (attribution.json)',
  licenseUrl: 'https://download.mapterhorn.com/attribution.json',
  resolutionM: 5,
  status: 'partial',
  verifiedOn: '2026-12-05',
  notes: 'In regione: Trentino 5 m, Alto Adige 2,5 m, Veneto probabilmente 10–30 m. Tessere fino a z15.',
};

const BZ_WCS = 'https://geoservices9.civis.bz.it/geoserver/ows';
const BZ_BOUNDS: Bounds = [10.38, 46.21, 12.48, 47.1];
/** Lyngen Alps (Norvegia), dentro il confine con Svezia e Finlandia. */
export const LYNGEN_BOUNDS: Bounds = [19.4, 69.3, 20.85, 70.1];

/**
 * Etichette vettoriali (cime, località, strade, acque) da OpenFreeMap, schema OpenMapTiles, dati OSM.
 * Verificato 2026-12-06: gratuito, senza chiave né limiti dichiarati, attribuzione obbligatoria
 * (fornita dal TileJSON). Tessere fino a z14, sovra-zoom oltre.
 */
export const LABELS = {
  tilejson: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
} as const;

/**
 * Ricerca luoghi con suggerimenti mentre si scrive: Photon (komoot, dati OpenStreetMap).
 * Verificato 2026-12-06: gratuito, senza chiave, "please be fair - extensive usage will be throttled",
 * nessuna garanzia di disponibilità; lingue default/de/en/fr (niente `it`: si usa il nome locale).
 * Nominatim è escluso: la sua policy vieta l'autocompletamento lato client.
 */
export const SEARCH = {
  endpoint: 'https://photon.komoot.io/api/',
  limit: 8,
  attribution: '<a href="https://photon.komoot.io" target="_blank" rel="noopener">Ricerca: Photon</a>',
} as const;

/** Strati del DEM HD, in ordine di priorità. */
export const HD_DEM = {
  /**
   * DTM LiDAR PAT 0,5 m convertito in tessere locali (npm run tiles:tn): il servizio
   * ufficiale distribuisce fogli ASCII da 500 m, non un WCS/WMTS. Se le tessere non
   * esistono lo strato viene semplicemente omesso.
   */
  tn05: {
    id: 'tn-dtm-05',
    label: 'DTM Trentino LiDAR 0,5 m',
    metadataUrl: '/local-dem/tn-dtm-05/metadata.json',
    tiles: '/local-dem/tn-dtm-05/{z}/{x}/{y}.png',
    attribution:
      '<a href="https://siat.provincia.tn.it/stem/" target="_blank" rel="noopener">' +
      'Provincia Autonoma di Trento – Servizio Geologico, LiDAR DTM 0,5 m</a> (CC BY 4.0)',
  },
  /** DSM First LiDAR PAT 0,5 m: tessere locali come tn05 (sviluppo); sul sito, archivi per zona (demArchives.ts). */
  tnDsm05: {
    id: 'tn-dsm-05',
    label: 'DSM Trentino LiDAR 0,5 m',
    metadataUrl: '/local-dem/tn-dsm-05/metadata.json',
    tiles: '/local-dem/tn-dsm-05/{z}/{x}/{y}.png',
    attribution:
      '<a href="https://siat.provincia.tn.it/stem/" target="_blank" rel="noopener">' +
      'Provincia Autonoma di Trento – Servizio Geologico, LiDAR DSM First 0,5 m</a> (CC BY 4.0)',
  },
  bz05: {
    id: 'bz-dtm-05',
    label: 'DTM Alto Adige 0,5 m',
    endpoint: BZ_WCS,
    coverageId: 'p_bz-Elevation__DigitalTerrainModel-0.5m',
    resolutionM: 0.5,
    minZoom: 16,
    bounds: BZ_BOUNDS,
    note: 'Solo aree di fondovalle/insediamenti (verificato: assente su Sella, Sassolungo, Piz Boè).',
  },
  /**
   * DTM Norvegia (Kartverket, laser), WCS "Høyde DTM Sømløs" (CC BY 4.0, Fees NONE, CORS *),
   * solo sulle Lyngen Alps (richiesta dell'utente, 2026-12-07). Misurato a Jiehkkevárri e Lenangen:
   * griglia nativa 0,5 m (a 0,25 m i valori si ripetono a coppie, a 0,5 m mai). Nessun NoData
   * dichiarato: mare e fuori Norvegia valgono 0, quindi il riquadro resta dentro il confine.
   */
  no05: {
    id: 'no-dtm-05',
    label: 'DTM Norvegia (Kartverket) 0,5 m',
    endpoint: 'https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm_somlos',
    coverageId: 'las_dtm',
    crs: 'EPSG:25833',
    wcsVersion: '1.0.0',
    zeroIsNoData: true,
    resolutionM: 0.5,
    // Ai passi 2–16 m il servizio ha buchi (valore 0: 2–15% dei pixel, misurato 2026-12-07), a 0,5–1 m
    // no. Da z16 (0,84 m a 69,5° N) il passo chiesto resta ≤ 1 m; sotto, Mapterhorn ha lo stesso rilievo a 1 m.
    minZoom: 16,
    bounds: LYNGEN_BOUNDS,
    attribution:
      '<a href="https://www.kartverket.no/api-og-data/terrengdata" target="_blank" rel="noopener">© Kartverket – DTM laser 0,5 m (Lyngen)</a> (CC BY 4.0)',
  },
  bz25: {
    id: 'bz-dtm-25',
    label: 'DTM Alto Adige 2,5 m',
    endpoint: BZ_WCS,
    coverageId: 'p_bz-Elevation__DigitalTerrainModel-2.5m',
    resolutionM: 2.5,
    minZoom: 12,
    bounds: BZ_BOUNDS,
    note: 'Intera provincia.',
  },
  /**
   * DSM (superficie: edifici, alberi, ponti) dello stesso WCS. Verificato 2026-12-06:
   * coperture "Modello Digitale della Superficie", EPSG:25832, NoData −9999, CC0.
   */
  bzDsm05: {
    id: 'bz-dsm-05',
    label: 'DSM Alto Adige 0,5 m',
    endpoint: BZ_WCS,
    coverageId: 'p_bz-Elevation__DigitalElevationModel-0.5m',
    resolutionM: 0.5,
    minZoom: 16,
    bounds: BZ_BOUNDS,
  },
  bzDsm25: {
    id: 'bz-dsm-25',
    label: 'DSM Alto Adige 2,5 m',
    endpoint: BZ_WCS,
    coverageId: 'p_bz-Elevation__DigitalElevationModel-2.5m',
    resolutionM: 2.5,
    minZoom: 12,
    bounds: BZ_BOUNDS,
  },
  dsmAttribution:
    '<a href="https://data.civis.bz.it/dataset/modello-digitale-della-superficie-dsm-05m" target="_blank" rel="noopener">' +
    'Provincia autonoma di Bolzano – DSM 0,5 m / 2,5 m</a> (CC0)',
  attribution:
    '<a href="https://data.civis.bz.it/dataset/modello-digitale-del-terreno-dtm-05m" target="_blank" rel="noopener">' +
    'Provincia autonoma di Bolzano – DTM 0,5 m / 2,5 m</a> (CC0)',
  /** Livello massimo delle tessere HD (256 px): a z18 il passo è ~0,41 m a 46,5° N. */
  maxzoom: 18,
} as const;

// ---------------------------------------------------------------- immagini

const BZ_ATTR = (label: string): string =>
  `<a href="https://natur-raum.provinz.bz.it/de/geodienste-nutzen" target="_blank" rel="noopener">Provincia autonoma di Bolzano – ${label}</a>`;
const BZ_WMTS = (layer: string): string[] => [
  `https://geoservices.buergernetz.bz.it/mapproxy/wmts/p_bz-Orthoimagery:${layer}/EPSG_3857/{z}/{x}/{y}.png`,
];
const BZ_IMG_BOUNDS: Bounds = [10.3507, 46.175, 12.5246, 47.1414];

function bz(
  id: string,
  layer: string,
  label: string,
  resolutionM: number,
  date: string,
  season: Season,
  license = 'CC0 (dichiarazione generale del portale)',
  extra: Partial<ImagerySource> = {},
): ImagerySource {
  return {
    id,
    label,
    provider: 'Provincia autonoma di Bolzano',
    tiles: BZ_WMTS(layer),
    tileSize: 256,
    maxzoom: 19,
    bounds: BZ_IMG_BOUNDS,
    resolutionM,
    date,
    season,
    attribution: BZ_ATTR(label),
    license,
    licenseUrl: 'https://natur-raum.provinz.bz.it/de/geodienste-nutzen',
    status: 'verified',
    verifiedOn: '2026-12-05',
    ...extra,
  };
}

/**
 * Ortofoto nazionali AGEA (servizio di tessere ArcGIS, EPSG:3857, 256 px). Verificato 2026-12-06:
 * CORS presente, JPEG dentro la copertura e PNG trasparente fuori, pixel dichiarato 0,2 m (tessere solo fino a z18, ~0,4 m),
 * licenza CC BY 4.0 (note legali del Geoportale AGEA). Ogni anno copre un gruppo di regioni;
 * mesi di volo non indicati nel catalogo. Fonte dell'idea: TopoAlpin; dati verificati su AGEA.
 */
function agea(year: number, regions: string): ImagerySource {
  return {
    id: `agea-${year}`,
    label: `Ortofoto AGEA ${year}`,
    provider: 'AGEA – Agenzia per le Erogazioni in Agricoltura',
    tiles: [`https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_${year}/ImageServer/tile/{z}/{y}/{x}`],
    tileSize: 256,
    // La cache di tessere arriva a z18 (maxScale 2256,99 nei metadati; z19 = 404 in 9 punti su 9, 2026-12-09):
    // oltre, MapLibre ingrandisce la z18. Il pixel dichiarato è 0,2 m, ma le tessere a z18 hanno ~0,41 m a 46° N.
    maxzoom: 18,
    bounds: [6.6, 35.4, 18.6, 47.1],
    // Pixel a terra delle tessere z18 a 46° N (calcolato), non i 0,2 m del dato originale, che il servizio non dà.
    resolutionM: 0.4,
    date: `${year}, mesi non indicati`,
    season: 'non-nota',
    attribution: `<a href="https://geoportale.agea.gov.it/legal-notes" target="_blank" rel="noopener">AGEA – Ortofoto ${year}</a> (CC BY 4.0)`,
    license: 'CC BY 4.0',
    licenseUrl: 'https://geoportale.agea.gov.it/legal-notes',
    status: 'verified',
    verifiedOn: '2026-12-06',
    notes: `Copertura ${year}: ${regions}.`,
  };
}

/** Ortofoto nazionali dei paesi alpini confinanti (servizi WMTS ufficiali, CORS `*`, verificati 2026-12-06). */
const ALPINE_NEIGHBOURS: ImagerySource[] = [
  {
    id: 'ch-swissimage',
    label: 'SWISSIMAGE (Svizzera)',
    provider: 'swisstopo – Ufficio federale di topografia',
    tiles: ['https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg'],
    tileSize: 256,
    minzoom: 10,
    maxzoom: 20,
    bounds: [5.9, 45.8, 10.5, 47.85],
    resolutionM: 0.1,
    date: 'Aggiornamento a rotazione (ciclo di 3 anni), data per zona non indicata',
    season: 'non-nota',
    whiteNoData: true,
    attribution: '<a href="https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10" target="_blank" rel="noopener">© swisstopo</a> SWISSIMAGE',
    license: 'Open Government Data swisstopo (uso libero con citazione della fonte)',
    licenseUrl: 'https://www.geo.admin.ch/en/general-terms-of-use-fsdi',
    status: 'verified',
    verifiedOn: '2026-12-06',
    notes: 'Fair use WMTS: 1200 richieste/minuto. Da z10: sotto, panoramiche anche fuori dalla Svizzera. Fuori copertura tessere bianche (tolte dal filtro).',
  },
  {
    id: 'at-basemap',
    label: 'Ortofoto basemap.at (Austria)',
    provider: 'basemap.at – geoland.at (Länder austriaci)',
    tiles: ['https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg'],
    tileSize: 256,
    minzoom: 10,
    maxzoom: 19,
    bounds: [9.5, 46.35, 17.2, 49.05],
    resolutionM: 0.29,
    date: 'Aggiornamento annuale a rotazione, data per zona non indicata',
    season: 'non-nota',
    whiteNoData: true,
    attribution: 'Datenquelle: <a href="https://basemap.at" target="_blank" rel="noopener">basemap.at</a> (CC BY 4.0)',
    license: 'CC BY 4.0 (Open Government Data Österreich)',
    licenseUrl: 'https://basemap.at/en',
    status: 'verified',
    verifiedOn: '2026-12-06',
    notes: '29 cm in generale, 15 cm nelle aree di dettaglio (dichiarato). Fuori dall’Austria tessere bianche (tolte dal filtro) o 404.',
  },
  {
    id: 'de-by-dop',
    label: 'Ortofoto Baviera',
    provider: 'Bayerische Vermessungsverwaltung',
    tiles: ['https://wmtsod1.bayernwolke.de/wmts/by_dop/smerc/{z}/{x}/{y}'],
    tileSize: 256,
    maxzoom: 19,
    bounds: [8.95, 47.25, 13.85, 50.6],
    resolutionM: 0.4,
    date: 'Data non indicata',
    season: 'non-nota',
    whiteNoData: true,
    attribution:
      '© Datenquellen: <a href="https://geodaten.bayern.de/odd/m/3/pdf/WMTS_Nutzungshinweise.pdf" target="_blank" rel="noopener">Bayerische Vermessungsverwaltung</a>, ' +
      'Europäische Union, enthält Copernicus Sentinel-2 Daten 2018, verarbeitet durch das BKG',
    license: 'Uso libero, anche commerciale, con citazione della fonte (note d’uso WMTS)',
    licenseUrl: 'https://geodaten.bayern.de/odd/m/3/pdf/WMTS_Nutzungshinweise.pdf',
    status: 'partial',
    verifiedOn: '2026-12-06',
    notes: 'Risoluzione del WMTS non indicata (0,4 m è quella del WMS DOP40: ipotesi). Fuori dalla Baviera tessere bianche.',
  },
  {
    id: 'fr-ign',
    label: 'BD ORTHO IGN (Francia)',
    provider: 'IGN – Institut national de l’information géographique et forestière',
    tiles: [
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal' +
        '&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    ],
    tileSize: 256,
    // Fino a z12 il servizio mostra un satellitare con nubi anche fuori dalla Francia.
    minzoom: 13,
    // Nessun bianco, ma il 404 fuori copertura deve diventare una tessera vuota: altrimenti
    // MapLibre stira la tessera genitore.
    whiteNoData: true,
    maxzoom: 19,
    bounds: [5.0, 43.5, 7.8, 46.6],
    resolutionM: 0.2,
    date: 'Voli a ciclo triennale, data per zona non indicata',
    season: 'non-nota',
    attribution: '<a href="https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO" target="_blank" rel="noopener">IGN – BD ORTHO®</a> (Licence Ouverte)',
    license: 'Licence Ouverte / Open Licence',
    licenseUrl: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO',
    status: 'verified',
    verifiedOn: '2026-12-06',
    notes: 'Limitata alle Alpi francesi (bounds), da z13. Fuori copertura 404 (diventa una tessera vuota).',
  },
];

/**
 * Chiave API di ArcGIS Location Platform (account gratuito dell'utente, privilegio solo "Basemaps",
 * limitata al dominio del sito). Arriva dalla build (secret di GitHub `ESRI_API_KEY`, o `.env.local`
 * in sviluppo) e finisce nel JS pubblico come ogni chiave lato client: non è in Git. Senza chiave il
 * layer non esiste.
 */
export const ESRI_API_KEY = import.meta.env.VITE_ESRI_API_KEY?.trim() || undefined;

/** Id dello strato Esri World Imagery (presente solo con la chiave). */
export const ESRI_WORLD_ID = 'esri-world';

/**
 * Esri World Imagery in tutto il mondo, da z12, tra Sentinel-2 e le ortofoto ufficiali (verificato
 * 2026-12-07, SOURCES.md). Risoluzione e data cambiano per zona (metadati Esri: 0,31 m 2025 alle
 * Lyngen e in Trentino, 0,5 m 2022 sull'Adamello, ma anche immagini invernali): qui non se ne dichiara
 * una sola. Endpoint con chiave `ibasemaps-api.arcgis.com` (senza: "Token Required"), CORS `*`.
 * Contratto: cache solo entro le intestazioni HTTP (24 h), quindi niente copie offline né download di zona.
 */
export function esriWorld(key: string): ImagerySource {
  return {
    id: ESRI_WORLD_ID,
    label: 'Esri World Imagery',
    provider: 'Esri (immagini Vantor, Earthstar Geographics e altri fornitori)',
    tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`],
    tileSize: 256,
    // Sotto z12 Esri usa un mosaico a 15 m: Sentinel-2 (10 m) è migliore.
    minzoom: 12,
    maxzoom: 19,
    // Il livello massimo cambia per zona (2026-12-09, Marocco −4,01° 31,10°: z18 sì, z19 404): si ingrandisce l'antenata.
    parentFallback: 3,
    date: 'Variabile per zona (metadati Esri), anche immagini invernali',
    season: 'non-nota',
    attribution:
      'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | ' +
      'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
    license: 'ArcGIS Location Platform Agreement (account gratuito, quota mensile; cache solo 24 h)',
    licenseUrl: 'https://www.esri.com/content/dam/esrisites/en-us/media/legal/platform/platform-legal.pdf',
    status: 'partial',
    verifiedOn: '2026-12-07',
    notes: 'Testo esatto dell\'attribuzione non verificato; tessere escluse dalla cache offline (contratto, art. 3.1.d.6).',
  };
}

/**
 * Strato fisso a bassa risoluzione sotto le foto (stesse tessere di Sentinel-2 senza nubi, solo fino a z6): sempre
 * caricato, quindi zoomando indietro c'è sempre qualcosa da scalare in attesa delle tessere nuove (src/map/style.ts).
 */
export const BASE_LOWRES_ID = 'base-lowres';
export const BASE_LOWRES_MAXZOOM = 6;
/** Sotto a questo, ancora, tutto il mondo (precaricato in idle, src/map/worldPrefetch.ts): non ha buchi ai bordi. */
export const BASE_WORLD_ID = 'base-world';
export const BASE_WORLD_MAXZOOM = 4;
export const BASE_LOWRES_SOURCE_ID = 's2cloudless-2024';

/** URL del Cloudflare Worker (proxy PAT e Sentinel-2 datato); assente in locale senza .env. */
export const WORKER_URL = absoluteUrl(import.meta.env.VITE_PAT_WMS_PROXY?.trim().replace(/\/+$/, ''));

/** Base delle tessere del WMS IRDAT del Friuli (il servizio non ha CORS): Worker, altrimenti proxy di Vite (src/lib/fvgUrl.ts). */
const FVG_BASE = WORKER_URL ?? (typeof location === 'undefined' ? '' : `${location.origin}/proxy`);

export const IMAGERY: ImagerySource[] = [
  bz('bz-2023', 'Aerial-2023-RGB', 'Ortofoto Alto Adige 2023', 0.2, '2023, mesi non indicati', 'non-nota'),
  bz('bz-2020', 'Aerial-2020-RGB', 'Ortofoto Alto Adige 2020', 0.2, '2020, mesi non indicati', 'non-nota'),
  bz('bz-2015', 'Aerial-2015-RGB', 'Ortofoto Alto Adige 2015', 0.2, 'Agosto–settembre 2015, correzioni a ottobre', 'estate-autunno', undefined, {
    notes: 'Parte settentrionale della provincia (comprende la Sella). Date dai metadati WMS.',
  }),
  bz('bz-2014-agea', 'Aerial-2014-AgEA-RGB', 'Ortofoto AGEA 2014', 0.5, '2014, mesi non indicati', 'non-nota', 'CC BY 4.0 (metadati WMS)'),
  bz('bz-2011-agea', 'Aerial-2011-AgEA-RGB', 'Ortofoto AGEA 2011', 0.5, '2011, mesi non indicati', 'non-nota', 'CC BY 4.0 (metadati WMS)'),
  bz('bz-2008-agea', 'Aerial-2008-AgEA-RGB', 'Ortofoto AGEA 2008', 0.5, '2008, mesi non indicati', 'non-nota', 'CC BY 4.0 (metadati WMS)'),
  bz('bz-2006', 'Aerial-2006-RGB', 'Ortofoto Alto Adige 2006', 0.5, '2006, mesi non indicati', 'non-nota'),
  bz('bz-1999', 'Aerial-1999-RGB', 'Ortofoto Alto Adige 1999', 1, '1999, mesi non indicati', 'non-nota'),
  bz('bz-1982', 'Aerial-1982-1985-BW', 'Ortofoto Alto Adige 1982–85 (bianco e nero)', 1, '1982–1985', 'non-nota'),
  // Anni su regioni diverse: l'ordine non cambia l'immagine, ma con la cascata (src/map/cascade.ts) si chiede prima
  // quello in cima. Il 2023 (Trentino-Alto Adige) sopra: lì il 2024 non si scarica più (misurato 2026-12-09, Trento).
  agea(2024, 'Veneto, Lombardia, Piemonte, Valle d’Aosta (e regioni non alpine)'),
  agea(2023, 'Trentino-Alto Adige, Friuli Venezia Giulia (e regioni non alpine)'),
  ...ALPINE_NEIGHBOURS,
  ...(ESRI_API_KEY ? [esriWorld(ESRI_API_KEY)] : []),
  {
    id: 'fvg-2020',
    label: 'Ortofoto Friuli Venezia Giulia 2017–2020',
    provider: 'Regione autonoma Friuli Venezia Giulia (IRDAT)',
    // WMS senza CORS: Worker (/fvg/wms) o proxy di Vite; fuori dal Friuli risponde nero piatto, tolto dal filtro (blackNoData).
    tiles: [
      `${FVG_BASE}/fvg/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=trueorto_FVG_1720&STYLES=` +
        '&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
    ],
    tileSize: 256,
    maxzoom: 19,
    bounds: [12.293, 45.554, 13.927, 46.668],
    resolutionM: 0.2,
    date: 'Voli 2017–2020, mesi non indicati',
    season: 'non-nota',
    whiteNoData: true,
    blackNoData: true,
    attribution:
      '<a href="https://irdat.regione.fvg.it/consultatore-dati-ambientali-territoriali/home?language=it" target="_blank" rel="noopener">' +
      'True ortofoto 2017–2020 © Regione autonoma Friuli Venezia Giulia</a> (CC BY 4.0)',
    license: 'CC BY 4.0 (metadati del dataset; il catalogo IRDAT indica in generale IODL 2.0)',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    status: 'partial',
    verifiedOn: '2026-12-14',
    notes:
      'WMS senza CORS: serve il Worker. Risoluzione 0,2 m dichiarata ma non misurata; licenza da riconfermare sulla scheda IRDAT.',
  },
  {
    id: 'tn-2015',
    label: 'Ortofoto Trentino 2015',
    provider: 'Provincia autonoma di Trento',
    // Proxy (il WMS non invia CORS): Vite in dev/preview, Cloudflare Worker nelle build statiche
    // (src/lib/patUrl.ts) + filtro del bianco di "nessun dato" nelle panoramiche (src/lib/nodataMask.ts).
    tiles: [
      'patmask:///proxy/pat-wms/ecw-rgb-2015/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ecw-rgb-2015&STYLES=' +
        '&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
    ],
    tileSize: 256,
    maxzoom: 19,
    bounds: [10.4055, 45.626, 12.021, 46.5756],
    resolutionM: 0.2,
    date: 'Voli 2014–2016, prevalente 2015, mesi non indicati',
    season: 'non-nota',
    attribution:
      '<a href="https://www.provincia.tn.it/en/News/Insights/Digital-orthophotos-2015" target="_blank" rel="noopener">' +
      'Ortofoto Digitale 2015 - PAT</a>, Ufficio Sistemi Informativi – Servizio Geologico (CC BY 2.5 IT)',
    license: 'CC BY 2.5 Italia',
    licenseUrl: 'https://pctrento.it/PORTALE/OFD2015/licenza_ofd_2015.pdf',
    status: 'verified',
    verifiedOn: '2026-12-05',
    notes:
      'WMS senza CORS: serve un proxy (Vite in dev/preview, Cloudflare Worker su GitHub Pages). ' +
      'Alle basse risoluzioni ghiacciai estesi sul bordo tessera possono mostrare il layer sottostante.',
  },
  {
    id: 's2cloudless-2024',
    label: 'Sentinel-2 senza nubi 2024',
    provider: 'EOX IT Services (Copernicus Sentinel-2)',
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
    tileSize: 256,
    maxzoom: 15,
    resolutionM: 10,
    date: 'Mosaico 2024 senza nubi',
    season: 'annuale',
    fallback: true,
    attribution:
      '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH ' +
      '(Contains modified Copernicus Sentinel data 2024)',
    license: 'CC BY-NC-SA 4.0 (uso non commerciale)',
    licenseUrl: 'https://cloudless.eox.at/documentation/license',
    status: 'partial',
    verifiedOn: '2026-12-05',
    notes: 'Licenza dati verificata; termini dell’endpoint WMTS pubblico non trovati.',
  },
];

/** Un percorso relativo (proxy di sviluppo "/cf-worker") diventa assoluto: MapLibre scarica le tessere in un web worker. */
function absoluteUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  if (/^https?:\/\//.test(u) || typeof location === 'undefined') return u;
  return new URL(u, location.origin).href.replace(/\/+$/, '');
}

export const S2_RECENT_ID = 's2-recent';
/** "Stagioni": stessa fonte Sentinel-2 datata, scelta tra il giorno migliore di ognuno degli ultimi 12 mesi. */
export const S2_SEASONS_ID = 's2-seasons';
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

/**
 * Sentinel-2 L2A di un giorno preciso (CDSE, via Worker). Tessere, data e stagione
 * cambiano con la data scelta: vedi setS2Date. Zoom 8–14 (10 m ≈ z14), in tutto il mondo (worker/s2Region.ts).
 */
export const S2_RECENT: ImagerySource = {
  id: S2_RECENT_ID,
  label: 'Sentinel-2 del giorno',
  provider: 'Copernicus Data Space Ecosystem (Sentinel-2 L2A)',
  tiles: [s2TileTemplate(WORKER_URL ?? '', yesterday)],
  tileSize: 256,
  // Il Worker serve solo z8–14 (MIN_Z e MAX_Z in worker/s2.ts): senza minzoom, a scala nazionale la mappa chiedeva
  // tessere z5–7, tutte 400, con l'avviso "tessere non caricate" (2026-12-12). Sotto si vede il mosaico 2024.
  minzoom: 8,
  maxzoom: 14,
  bounds: S2_REGION,
  resolutionM: 10,
  date: 'Data da scegliere',
  season: 'non-nota',
  attribution:
    '<a href="https://dataspace.copernicus.eu" target="_blank" rel="noopener">Copernicus Data Space Ecosystem</a> ' +
    `(Contains modified Copernicus Sentinel data ${new Date().getFullYear()})`,
  license: 'Dati Copernicus Sentinel: accesso libero e gratuito, con attribuzione',
  licenseUrl: 'https://dataspace.copernicus.eu/terms-and-conditions',
  status: 'partial',
  verifiedOn: '2026-12-06',
  notes: 'Colori naturali con alte luci compresse (neve leggibile). Nuvolosità indicata = quella della scena di 110 km, non locale.',
};

/** Aggiorna la fonte Sentinel-2 datata (mutazione voluta: stile, legenda e copertura la leggono da qui). */
export function setS2Date(date: string, cloud: number): void {
  if (!WORKER_URL) return;
  S2_RECENT.tiles = [s2TileTemplate(WORKER_URL, date)];
  S2_RECENT.date = `${fmtDate(date)} · nubi ${Math.round(cloud)}% sulla scena`;
  S2_RECENT.season = seasonForDate(date);
}

if (WORKER_URL) IMAGERY.push(S2_RECENT);

export const imageryById = (id: string): ImagerySource => {
  const s = IMAGERY.find((i) => i.id === id);
  if (!s) throw new Error(`Sorgente immagini sconosciuta: ${id}`);
  return s;
};

/**
 * Combinazioni selezionabili. `layers` dal basso verso l'alto: il primo è lo sfondo,
 * l'ultimo la fonte principale. Le fonti provinciali sono trasparenti fuori copertura.
 */
export type SetGroup = 'migliore' | 'archivio' | 'satellite' | 'rilievo';

/** Set senza fotografie: solo la forma del terreno, con l'ombreggiatura sempre accesa. */
export const RELIEF_SET_ID = 'rilievo';

export interface ImagerySet {
  id: string;
  label: string;
  /** Fonte principale (determina stagione e data mostrate nel selettore, e l'area in cui il set esiste). */
  primary: string;
  layers: string[];
  group: SetGroup;
  /** Testo al posto di risoluzione e data della fonte principale (set che cambiano fonte per zona). */
  summary?: string;
  /** Fonti che contano come "immagini del set" (default: la principale); le altre fanno da sfondo. */
  own?: string[];
}

/** Esri tra Sentinel-2 e le ortofoto, se c'è la chiave. */
const ESRI: string[] = ESRI_API_KEY ? [ESRI_WORLD_ID] : [];
/**
 * Archivio della zona: solo la fonte scelta, senza sfondo (2026-12-11). Fuori copertura si vede il terreno
 * (fondo grigio, con l'ombreggiatura se accesa) e la barra dice "Nessuna immagine": così è chiaro dove la foto finisce.
 */
const bzSet = (id: string, label: string): ImagerySet => ({ id, label, primary: id, layers: [id], group: 'archivio' });

/** Ordine del selettore: la migliore per zona, poi l'archivio dal più recente, poi il satellite. */
export const IMAGERY_SETS: ImagerySet[] = [
  // Migliore per zona: Alto Adige 2023 (provinciale) sopra, AGEA 2023 (Trentino) e 2024 (Veneto e Lombardia) sotto.
  // Niente Trentino 2015: più dettagliato (20 cm) ma con colori meno vivaci di AGEA (provato il 2026-12-11, scelta dell'utente).
  {
    id: 'recenti',
    // Nome scelto il 2026-12-08: "Più recenti" si confondeva con il satellite di un giorno a scelta (oggi "Satellite live").
    label: 'Migliore per zona',
    primary: 'bz-2023',
    layers: ['s2cloudless-2024', ...ESRI, ...ALPINE_NEIGHBOURS.map((s) => s.id), 'agea-2024', 'agea-2023', 'fvg-2020', 'bz-2023'],
    group: 'migliore',
    summary: 'In ogni zona la foto aerea più dettagliata; dove manca Esri, poi Sentinel-2',
  },
  // Satellite live in cima, accanto a "Migliore per zona" (2026-12-11): le due scelte "di oggi", valide ovunque.
  ...(WORKER_URL ? [{ id: S2_RECENT_ID, label: 'Satellite live (Sentinel-2, ultimi passaggi)', primary: S2_RECENT_ID, layers: ['s2cloudless-2024', S2_RECENT_ID], group: 'migliore' as const, summary: 'Un passaggio degli ultimi 90 giorni, a scelta; 10 m' }] : []),
  // Stagioni (2026-12-11): un mese a scelta tra gli ultimi 12 completi, nel giorno con meno nubi sulla scena. Stessa fonte
  // di Satellite live (una data alla volta): per questo le due voci hanno un testo fisso e la data sta sotto quella scelta.
  ...(WORKER_URL ? [{ id: S2_SEASONS_ID, label: 'Stagioni (Sentinel-2, giorno migliore del mese)', primary: S2_RECENT_ID, layers: ['s2cloudless-2024', S2_RECENT_ID], group: 'migliore' as const, summary: 'Ogni mese dell’ultimo anno nel giorno con meno nubi; 10 m' }] : []),
  { id: 'agea', label: 'AGEA 2023–2024 (Italia)', primary: 'agea-2023', layers: ['agea-2024', 'agea-2023'], group: 'archivio', own: ['agea-2024', 'agea-2023'] },
  // Ortofoto nazionali dei paesi confinanti: prima solo dentro "Migliore per zona", ora anche sceglibili (2026-12-11).
  // Fuori dal proprio paese le tessere sono bianche o 404: l'elenco le esclude con il controllo sui pixel.
  ...ALPINE_NEIGHBOURS.map((n): ImagerySet => ({ id: n.id, label: n.label, primary: n.id, layers: [n.id], group: 'archivio' })),
  // Mancava dall'elenco (il 2023 c'era solo dentro "Migliore per zona"): aggiunto il 2026-12-09.
  bzSet('bz-2023', 'Alto Adige 2023'),
  bzSet('bz-2020', 'Alto Adige 2020'),
  bzSet('bz-2015', 'Alto Adige 2015'),
  { id: 'fvg-2020', label: 'Friuli Venezia Giulia 2017–2020', primary: 'fvg-2020', layers: ['fvg-2020'], group: 'archivio' },
  { id: 'tn-2015', label: 'Trentino 2015', primary: 'tn-2015', layers: ['tn-2015'], group: 'archivio' },
  bzSet('bz-2014-agea', 'Alto Adige 2014 (AGEA)'),
  bzSet('bz-2011-agea', 'Alto Adige 2011 (AGEA)'),
  bzSet('bz-2008-agea', 'Alto Adige 2008 (AGEA)'),
  bzSet('bz-2006', 'Alto Adige 2006'),
  bzSet('bz-1999', 'Alto Adige 1999'),
  bzSet('bz-1982', 'Alto Adige 1982–85'),
  // Gruppo "Tutto il mondo": fonti senza confini regionali, sempre elencate.
  ...(ESRI_API_KEY
    ? [{ id: 'esri', label: 'Esri World Imagery', primary: ESRI_WORLD_ID, layers: ['s2cloudless-2024', ESRI_WORLD_ID], group: 'satellite' as const, summary: 'Foto aeree e satellitari (da zoom 12); data e risoluzione variano per zona' }]
    : []),
  { id: 's2', label: 'Sentinel-2 2024 senza nubi', primary: 's2cloudless-2024', layers: ['s2cloudless-2024'], group: 'satellite', summary: 'Mosaico satellitare annuale, 10 m' },
  { id: RELIEF_SET_ID, label: 'Mappa topografica (senza foto)', primary: 's2cloudless-2024', layers: [], group: 'rilievo', summary: 'Nessuna foto: boschi, prati, rocce e acque sotto il rilievo ombreggiato' },
];

/** Fonti proprie del set ("Migliore per zona" e "Solo rilievo": nessuna in particolare, valgono ovunque). */
export function ownSources(set: ImagerySet): ImagerySource[] {
  return set.group === 'migliore' || set.group === 'rilievo' ? [] : (set.own ?? [set.primary]).map(imageryById);
}

const touches = (a: Bounds, b: Bounds) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Filtro veloce: il riquadro di almeno una fonte propria tocca la vista (ovest, sud, est, nord).
 * I riquadri sono larghi (quello del Trentino comprende la Val Gardena): il controllo fine è sulle
 * tessere (src/map/coverage.ts).
 */
export function setAvailableIn(set: ImagerySet, view: Bounds): boolean {
  const own = ownSources(set);
  return !own.length || own.some((s) => !s.bounds || touches(s.bounds, view));
}

// ---------------------------------------------------------------- luoghi

export interface Place {
  id: string;
  name: string;
  group: string;
  /** Quota nominale della cima (m), da cartografia corrente; non misurata qui. */
  summitM?: number;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export const PLACES: Place[] = [
  { id: 'sella', name: 'Gruppo del Sella', group: 'Dolomiti', summitM: 3152, center: [11.8063, 46.5085], zoom: 12.6, pitch: 62, bearing: -25 },
  { id: 'sassolungo', name: 'Sassolungo', group: 'Dolomiti', summitM: 3181, center: [11.7316, 46.5222], zoom: 13.6, pitch: 68, bearing: -40 },
  { id: 'pizboe', name: 'Piz Boè', group: 'Gruppo del Sella', summitM: 3152, center: [11.8285, 46.5085], zoom: 14.6, pitch: 60, bearing: 20 },
  { id: 'marmolada', name: 'Marmolada', group: 'Dolomiti', summitM: 3343, center: [11.8508, 46.4342], zoom: 13, pitch: 62, bearing: 170 },
  // Cima Tosa vista da Madonna di Campiglio (ovest).
  { id: 'brenta', name: 'Dolomiti di Brenta', group: 'Dolomiti', summitM: 3173, center: [10.8750, 46.1600], zoom: 12.8, pitch: 62, bearing: 100 },
  // Carega e Sengio Alto visti da Recoaro (sud-est). Cima Carega 2259 m, la più alta delle Piccole Dolomiti:
  // nodo OSM 304859594 (45.7240, 11.1301, ele=2259) e it.wikipedia "Cima Carega", verificati 2026-12-08.
  { id: 'piccoledolomiti', name: 'Piccole Dolomiti', group: 'Prealpi venete', summitM: 2259, center: [11.1500, 45.7240], zoom: 12.4, pitch: 62, bearing: -55 },
  // Dal versante italiano (Courmayeur). Quota: misura 2023 (4805,6 m); varia di qualche metro con la neve.
  { id: 'montebianco', name: 'Monte Bianco', group: 'Alpi occidentali', summitM: 4806, center: [6.8652, 45.8326], zoom: 12.6, pitch: 62, bearing: -40 },
  // Corno Grande visto da Campo Imperatore (sud).
  { id: 'gransasso', name: 'Gran Sasso', group: 'Appennino', summitM: 2912, center: [13.5655, 42.4693], zoom: 13, pitch: 62, bearing: 0 },
  // Quota non indicata: cambia con le eruzioni.
  { id: 'etna', name: 'Etna', group: 'Sicilia', center: [14.9950, 37.7510], zoom: 12.2, pitch: 60, bearing: 0 },
  { id: 'jiehkkevarri', name: 'Jiehkkevárri', group: 'Lyngen Alps (Norvegia, DTM 0,5 m)', summitM: 1834, center: [19.8775, 69.4775], zoom: 13, pitch: 62, bearing: -160 },
];

export const START_PLACE = PLACES[0];
