import { Cesium3DTileset } from 'cesium';

/**
 * Strati facoltativi di Cesium ion: compaiono solo se `VITE_CESIUM_ION_TOKEN` è impostato (in `.env.local`, mai nel
 * repository né nella build pubblica). Il piano Community vale per progetti personali non commerciali.
 */
export const ION_TOKEN: string = import.meta.env.VITE_CESIUM_ION_TOKEN ?? '';

export interface IonLayer {
  id: string;
  label: string;
  assetId: number;
  note: string;
}

export const ION_LAYERS: IonLayer[] = [
  { id: 'osm', label: 'Edifici OpenStreetMap (mondo)', assetId: 96188, note: 'Cesium OSM Buildings, dati © OpenStreetMap contributors' },
  { id: 'google', label: 'Mesh fotorealistica Google (sperimentale)', assetId: 2275207, note: 'Google Photorealistic 3D Tiles tramite ion (termini Google: solo visualizzazione, nessuna cache, crediti visibili, non affiancare altre mappe). Nasconde terreno, foto e strati propri; il piano Community ammette 1.000 caricamenti iniziali al mese: non ricaricare la pagina di continuo.' },
];

export const loadIonLayer = (layer: IonLayer): Promise<Cesium3DTileset> => Cesium3DTileset.fromIonAssetId(layer.assetId, { maximumScreenSpaceError: layer.id === 'google' ? 8 : 16 });
