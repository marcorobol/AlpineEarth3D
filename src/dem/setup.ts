import { FetchSource, PMTiles } from 'pmtiles';
import { swissDsmLayer, SWISS_DSM_ATTRIBUTION } from './swissDsm';
import { dtmArchiveIds, TN_DSM_REGION_ARCHIVES, TN_DSM_ZONES, TN_DTM_REGION_ARCHIVES, zoneArchiveIds, type DsmZone } from '../config/demArchives';
import { HD_DEM, MAPTERHORN, WORKER_URL } from '../config/sources';
import { groundPixelM } from '../lib/mercator';
import { Semaphore } from '../lib/async';
import { HdDem } from './hdDem';
import { wcsLayer, xyzTerrariumLayer, type DemLayer } from './layers';

/** Metadati delle tessere locali Trentino 0,5 m (scripts/build-tn-tiles.ts). */
export interface LocalDemMeta {
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  tileSize: number;
  resolutionM: number;
  index: Record<string, string[]>;
}

export interface HdDemSetup {
  hd: HdDem;
  /** Superficie (edifici, alberi): DSM Trentino locale → DSM Alto Adige 0,5 → 2,5 m, poi gli strati di `hd`. */
  dsm: HdDem;
  tnMeta: LocalDemMeta | null;
  /** Attribuzioni degli strati locali facoltativi effettivamente attivi, per modalità. */
  extraAttribution: string[];
  dsmExtraAttribution: string[];
}

type LocalSource = { id: string; label: string; metadataUrl: string; tiles: string };

/** Metadati delle tessere locali, o null se assenti (o disattivate per il sito statico). */
async function localMeta(src: LocalSource): Promise<LocalDemMeta | null> {
  if (import.meta.env.VITE_LOCAL_DEM === 'off') return null;
  const meta = await fetch(src.metadataUrl)
    .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<LocalDemMeta>) : null))
    .catch(() => null);
  if (!meta) console.info(`[dem] tessere ${src.label} assenti: vedi README (npm run tiles:tn)`);
  return meta;
}

function localLayer(src: LocalSource, meta: LocalDemMeta, onError: (id: string, e: unknown) => void): DemLayer {
  const index = new Set(Object.entries(meta.index).flatMap(([z, keys]) => keys.map((k) => `${z}/${k}`)));
  return xyzTerrariumLayer({
    id: src.id,
    label: src.label,
    url: src.tiles,
    tileSize: meta.tileSize,
    maxzoom: meta.maxzoom,
    minZoom: meta.minzoom,
    resolutionM: meta.resolutionM,
    bounds: meta.bounds,
    hasTile: (z, x, y) => index.has(`${z}/${x}/${y}`),
    onError,
  });
}

/**
 * Dove stanno gli archivi DEM: il Worker (`/dem/`, bucket R2) o, in sviluppo, `VITE_DEM_ARCHIVE_URL` (es. /local-dem
 * per provare archivi nuovi in data/tiles prima di caricarli).
 */
const LOCAL_ARCHIVES = import.meta.env.VITE_DEM_ARCHIVE_URL?.trim().replace(/\/+$/, '');
/**
 * Etichette degli archivi di tutto il Trentino: il dato di origine è il LiDAR PAT a 0,5 m, ma gli archivi sono a z16
 * (~1,6 m per pixel a 46° N), quindi la barra informazioni non deve dire 0,5 m.
 */
export const TN_REGION_LABEL = { dtm: 'DTM Trentino LiDAR ~1,6 m', dsm: 'DSM Trentino LiDAR ~1,6 m' } as const;
const DEM_ARCHIVE_BASE = LOCAL_ARCHIVES || (WORKER_URL ? `${WORKER_URL}/dem` : null);

/** Margine (gradi) attorno alla zona: i fogli da 500 m e le tessere sporgono oltre il riquadro scelto. */
const ZONE_MARGIN_DEG = 0.01;

/**
 * Archivio PMTiles di una zona DSM servito dal Worker (`/dem/<id>.pmtiles`, bucket R2): così il sito
 * statico ha il LiDAR Trentino senza cartelle locali. Confini e zoom vengono da TN_DSM_ZONES, quindi
 * l'archivio viene letto solo quando la vista entra nella zona; tessere assenti → strati successivi.
 */
function archiveLayer(
  id: string,
  zone: Pick<DsmZone, 'bbox' | 'maxzoom'> & { blocks?: string[]; format?: 'png' | 'webp' },
  label: string,
  onError: (id: string, e: unknown) => void,
  margin = ZONE_MARGIN_DEG,
): DemLayer {
  const archive = new PMTiles(new FetchSource(`${DEM_ARCHIVE_BASE}/${id}.pmtiles`));
  const blocks = zone.blocks ? new Set(zone.blocks) : null;
  const [w, s, e, n] = zone.bbox;
  return xyzTerrariumLayer({
    id,
    label,
    url: '',
    tileSize: 256,
    maxzoom: zone.maxzoom,
    minZoom: 12,
    // Passo dei fogli 0,5 m; a z17 la tessera ne conserva ~0,8 m.
    resolutionM: zone.maxzoom >= 18 ? 0.5 : +groundPixelM(zone.maxzoom, 256, (s + n) / 2).toFixed(2), // z16 ≈ 1,6 m
    bounds: [w - margin, s - margin, e + margin, n + margin],
    // Archivi z16: solo le tessere dei propri blocchi z12 (i riquadri di archivi vicini si sovrappongono).
    hasTile: blocks ? (z, x, y) => z >= 12 && blocks.has(`${x >> (z - 12)}/${y >> (z - 12)}`) : undefined,
    getTile: async (z, x, y) => {
      const r = await archive.getZxy(z, x, y);
      return r ? new Blob([r.data], { type: zone.format === 'webp' ? 'image/webp' : 'image/png' }) : null;
    },
    onError,
  });
}

/** Strati DSM Trentino: cartella locale (sviluppo, area di prova) e archivi delle zone sul Worker. */
function tnDsmLayers(localMetaDsm: LocalDemMeta | null, onError: (id: string, e: unknown) => void): DemLayer[] {
  const local = localMetaDsm ? [localLayer(HD_DEM.tnDsm05, localMetaDsm, onError)] : [];
  if (!DEM_ARCHIVE_BASE) return local;
  // Prima le zone a piena risoluzione, poi tutto il Trentino a z16 (confini = blocchi z12 esatti).
  return [
    ...local,
    ...TN_DSM_ZONES.flatMap((zone) => zoneArchiveIds(zone).map((id) => archiveLayer(id, zone, HD_DEM.tnDsm05.label, onError))),
    ...TN_DSM_REGION_ARCHIVES.map((a) => archiveLayer(a.id, a, TN_REGION_LABEL.dsm, onError, 0)),
  ];
}

/** DTM Trentino 0,5 m: cartella locale (sviluppo, area di prova), archivi della zona e di tutta la provincia sul Worker. */
function tnDtmLayers(localMetaDtm: LocalDemMeta | null, onError: (id: string, e: unknown) => void): DemLayer[] {
  const local = localMetaDtm ? [localLayer(HD_DEM.tn05, localMetaDtm, onError)] : [];
  if (!DEM_ARCHIVE_BASE) return local;
  // Prima la zona a piena risoluzione, poi tutto il Trentino a z16 (confini = blocchi z12 esatti).
  return [
    ...local,
    ...TN_DSM_ZONES.flatMap((zone) => dtmArchiveIds(zone).map((id) => archiveLayer(id, zone, HD_DEM.tn05.label, onError))),
    ...TN_DTM_REGION_ARCHIVES.map((a) => archiveLayer(a.id, a, TN_REGION_LABEL.dtm, onError, 0)),
  ];
}

/**
 * DEM HD con la stessa priorità per tutti i renderer:
 * Trentino 0,5 m locale (se generato) → Alto Adige 0,5 m → 2,5 m (WCS) → Mapterhorn.
 * `onError(label, id, err)` riceve gli errori di rete/decodifica per strato.
 */
export async function createHdDem(onError: (label: string, id: string, err: unknown) => void): Promise<HdDemSetup> {
  const err = (label: string) => (id: string, e: unknown) => onError(label, id, e);
  const [tnMeta, tnDsmMeta] = await Promise.all([localMeta(HD_DEM.tn05), localMeta(HD_DEM.tnDsm05)]);
  const tnDsm = tnDsmLayers(tnDsmMeta, err(HD_DEM.tnDsm05.label));
  const tnDtm = tnDtmLayers(tnMeta, err(HD_DEM.tn05.label));
  const wcsLimit = new Semaphore(6);
  const dtmLayers: DemLayer[] = [
    ...tnDtm,
    wcsLayer({ ...HD_DEM.bz05, semaphore: wcsLimit, onError: err(HD_DEM.bz05.label) }),
    wcsLayer({ ...HD_DEM.bz25, semaphore: wcsLimit, onError: err(HD_DEM.bz25.label) }),
    // Lyngen Alps: Kartverket 0,5 m, prima di Mapterhorn (lì 1 m dallo stesso rilievo).
    wcsLayer({ ...HD_DEM.no05, semaphore: new Semaphore(4), onError: err(HD_DEM.no05.label) }),
    xyzTerrariumLayer({
      id: MAPTERHORN.id,
      label: 'Mapterhorn',
      url: MAPTERHORN.tiles[0],
      tileSize: MAPTERHORN.tileSize,
      maxzoom: MAPTERHORN.maxzoom,
      resolutionM: MAPTERHORN.resolutionM ?? 5,
      parentFallback: 6,
      onError: err('Mapterhorn'),
    }),
  ];
  const hd = new HdDem(dtmLayers);
  // Il DSM c'è in Alto Adige e nelle aree locali del Trentino: altrove si ricade sul terreno nudo.
  const dsm = new HdDem([
    ...tnDsm,
    wcsLayer({ ...HD_DEM.bzDsm05, semaphore: wcsLimit, onError: err(HD_DEM.bzDsm05.label) }),
    wcsLayer({ ...HD_DEM.bzDsm25, semaphore: wcsLimit, onError: err(HD_DEM.bzDsm25.label) }),
    swissDsmLayer(err('DSM Svizzera')),
    ...dtmLayers,
  ]);
  const extraAttribution = [...(tnDtm.length ? [HD_DEM.tn05.attribution] : []), HD_DEM.no05.attribution];
  return {
    hd,
    dsm,
    tnMeta,
    extraAttribution,
    dsmExtraAttribution: [SWISS_DSM_ATTRIBUTION, ...(tnDsm.length ? [HD_DEM.tnDsm05.attribution] : []), ...extraAttribution],
  };
}
