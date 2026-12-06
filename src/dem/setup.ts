import { HD_DEM, MAPTERHORN } from '../config/sources';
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
 * DEM HD con la stessa priorità per tutti i renderer:
 * Trentino 0,5 m locale (se generato) → Alto Adige 0,5 m → 2,5 m (WCS) → Mapterhorn.
 * `onError(label, id, err)` riceve gli errori di rete/decodifica per strato.
 */
export async function createHdDem(onError: (label: string, id: string, err: unknown) => void): Promise<HdDemSetup> {
  const [tnMeta, tnDsmMeta] = await Promise.all([localMeta(HD_DEM.tn05), localMeta(HD_DEM.tnDsm05)]);
  const err = (label: string) => (id: string, e: unknown) => onError(label, id, e);
  const wcsLimit = new Semaphore(6);
  const dtmLayers: DemLayer[] = [
    ...(tnMeta ? [localLayer(HD_DEM.tn05, tnMeta, err(HD_DEM.tn05.label))] : []),
    wcsLayer({ ...HD_DEM.bz05, semaphore: wcsLimit, onError: err(HD_DEM.bz05.label) }),
    wcsLayer({ ...HD_DEM.bz25, semaphore: wcsLimit, onError: err(HD_DEM.bz25.label) }),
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
    ...(tnDsmMeta ? [localLayer(HD_DEM.tnDsm05, tnDsmMeta, err(HD_DEM.tnDsm05.label))] : []),
    wcsLayer({ ...HD_DEM.bzDsm05, semaphore: wcsLimit, onError: err(HD_DEM.bzDsm05.label) }),
    wcsLayer({ ...HD_DEM.bzDsm25, semaphore: wcsLimit, onError: err(HD_DEM.bzDsm25.label) }),
    ...dtmLayers,
  ]);
  const extraAttribution = tnMeta ? [HD_DEM.tn05.attribution] : [];
  return {
    hd,
    dsm,
    tnMeta,
    extraAttribution,
    dsmExtraAttribution: [...(tnDsmMeta ? [HD_DEM.tnDsm05.attribution] : []), ...extraAttribution],
  };
}
