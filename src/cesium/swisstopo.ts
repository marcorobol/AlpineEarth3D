import { Cesium3DTileset } from 'cesium';

/** Livelli 3D Tiles di swisstopo (https://docs.geo.admin.ch/visualize-data/3d-tiles.html): gratuiti, senza chiave, CORS aperto. */
export interface SwissLayer {
  id: string;
  label: string;
  url: string;
}

const BASE = 'https://3d.geo.admin.ch';

export const SWISS_LAYERS: SwissLayer[] = [
  { id: 'buildings', label: 'Edifici', url: `${BASE}/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json` },
  { id: 'tlm', label: 'Ponti, funivie e altre costruzioni', url: `${BASE}/ch.swisstopo.swisstlm3d.3d/v1/tileset.json` },
  { id: 'vegetation', label: 'Vegetazione', url: `${BASE}/ch.swisstopo.vegetation.3d/v1/tileset.json` },
];

export const SWISS_ATTRIBUTION = '© swisstopo (3D Tiles)';

/** Carica un livello; `heightOffsetM` sposta in verticale (per allineare le quote al terreno, vedi `main.ts`). */
export function loadSwissLayer(layer: SwissLayer): Promise<Cesium3DTileset> {
  return Cesium3DTileset.fromUrl(layer.url, { maximumScreenSpaceError: 16 });
}
