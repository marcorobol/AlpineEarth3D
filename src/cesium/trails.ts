import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { LABELS, WORKER_URL } from '../config/sources';
import { OSM_TRAILS_ARCHIVE } from '../config/osmTrails';
import { LABELS_SOURCE_ID } from '../map/labels';
import { osmTrailLayers, OSM_TRAILS_POLYGON, OSM_TRAILS_SOURCE_ID, type Sport } from '../map/osmTrails';
import { trailLayers } from '../map/trails';
import { DemRasterProvider } from './demProvider';
import { compileLineLayers, drawLineTile, STYLE_TILE_PX, type SourceTile } from './styleRaster';
import { VectorSource } from './vectorSource';

/** Indirizzo dell'archivio sentieri OSM (stessa regola di `main.ts`): Worker o file locale in sviluppo. */
const osmTrailsUrl = (): string | undefined => {
  const local = import.meta.env.VITE_OSM_TRAILS_URL?.trim();
  return (local && new URL(local, location.href).href) || (WORKER_URL ? `${WORKER_URL}/dem/${OSM_TRAILS_ARCHIVE}.pmtiles` : undefined);
};

let labelsSource: Promise<VectorSource> | undefined;
/** Tessere vettoriali OpenFreeMap (strade, sentieri, nomi), caricate una volta sola. */
export const openFreeMapSource = (): Promise<VectorSource> => (labelsSource ??= VectorSource.fromTileJson(LABELS.tilejson));

/** Tessera della sorgente al livello `z`: se la sorgente non arriva a `z` si usa la madre al suo livello massimo. */
export async function sourceTile(src: VectorSource, z: number, x: number, y: number): Promise<SourceTile> {
  const dz = Math.max(0, z - src.maxzoom);
  const f = 2 ** dz;
  const px = Math.floor(x / f);
  const py = Math.floor(y / f);
  return { tile: await src.tile(z - dz, px, py).catch(() => null), dz, cx: x - px * f, cy: y - py * f };
}

export interface TrailOptions {
  sport: Sport;
  roads: boolean;
}

/**
 * Strato dei sentieri, delle forestali, degli impianti e delle strade: gli stessi strati e gli stessi stili della vista
 * MapLibre (`trailLayers`, `osmTrailLayers`), disegnati su canvas e appoggiati al terreno da Cesium.
 */
export async function createTrailProvider(opts: TrailOptions): Promise<DemRasterProvider> {
  const ofm = await openFreeMapSource();
  const url = osmTrailsUrl();
  const sources = new Map<string, VectorSource>([[LABELS_SOURCE_ID, ofm]]);
  let layers: LayerSpecification[];
  if (url) {
    sources.set(OSM_TRAILS_SOURCE_ID, VectorSource.fromPmtiles(url, 13));
    layers = [...trailLayers(true, OSM_TRAILS_POLYGON, opts.sport, opts.roads), ...osmTrailLayers(true, opts.sport)];
  } else {
    layers = trailLayers(true, undefined, opts.sport, opts.roads);
  }
  const lines = compileLineLayers(layers);
  return new DemRasterProvider(
    async (z, x, y) => {
      const tiles = new Map<string, SourceTile>();
      await Promise.all([...sources].map(async ([id, s]) => tiles.set(id, await sourceTile(s, z, x, y))));
      return drawLineTile(lines, tiles, z, x, y);
    },
    { minimumLevel: 0, maximumLevel: 17, tileSize: STYLE_TILE_PX, credit: '© OpenStreetMap contributors, OpenFreeMap' },
  );
}
