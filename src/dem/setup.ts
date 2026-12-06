import { HD_DEM, MAPTERHORN } from '../config/sources';
import { Semaphore } from '../lib/async';
import { HdDem } from './hdDem';
import { wcsLayer, xyzTerrariumLayer } from './layers';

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
  tnMeta: LocalDemMeta | null;
  /** Attribuzioni degli strati facoltativi effettivamente attivi. */
  extraAttribution: string[];
}

/**
 * DEM HD con la stessa priorità per tutti i renderer:
 * Trentino 0,5 m locale (se generato) → Alto Adige 0,5 m → 2,5 m (WCS) → Mapterhorn.
 * `onError(label, id, err)` riceve gli errori di rete/decodifica per strato.
 */
export async function createHdDem(onError: (label: string, id: string, err: unknown) => void): Promise<HdDemSetup> {
  const tnMeta: LocalDemMeta | null = import.meta.env.VITE_LOCAL_DEM === 'off'
    ? null
    : await fetch(HD_DEM.tn05.metadataUrl)
    .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<LocalDemMeta>) : null))
    .catch(() => null);
  if (!tnMeta) console.info('[dem] tessere Trentino 0,5 m assenti: vedi README (npm run tiles:tn)');
  const tnIndex = new Set(Object.entries(tnMeta?.index ?? {}).flatMap(([z, keys]) => keys.map((k) => `${z}/${k}`)));
  const err = (label: string) => (id: string, e: unknown) => onError(label, id, e);
  const wcsLimit = new Semaphore(6);
  const hd = new HdDem([
    ...(tnMeta
      ? [
          xyzTerrariumLayer({
            id: HD_DEM.tn05.id,
            label: HD_DEM.tn05.label,
            url: HD_DEM.tn05.tiles,
            tileSize: tnMeta.tileSize,
            maxzoom: tnMeta.maxzoom,
            minZoom: tnMeta.minzoom,
            resolutionM: tnMeta.resolutionM,
            bounds: tnMeta.bounds,
            hasTile: (z, x, y) => tnIndex.has(`${z}/${x}/${y}`),
            onError: err(HD_DEM.tn05.label),
          }),
        ]
      : []),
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
  ]);
  return { hd, tnMeta, extraAttribution: tnMeta ? [HD_DEM.tn05.attribution] : [] };
}
