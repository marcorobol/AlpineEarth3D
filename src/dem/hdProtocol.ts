import { addProtocol } from 'maplibre-gl';
import type { HdDem } from './hdDem';

export const HD_PROTOCOL = 'hddem';
export { HD_TILE_SIZE } from './hdDem';

/** Protocollo `hddem://{z}/{x}/{y}` per le sorgenti raster-dem di MapLibre. */
export function registerHdProtocol(hd: HdDem): void {
  addProtocol(HD_PROTOCOL, async (params) => {
    const m = /(\d+)\/(\d+)\/(\d+)/.exec(params.url);
    if (!m) throw new Error(`URL DEM non valido: ${params.url}`);
    return { data: await hd.tile(+m[1], +m[2], +m[3]) };
  });
}
