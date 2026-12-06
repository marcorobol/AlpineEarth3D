import proj4 from 'proj4';

/** ETRS89 / UTM 32N, CRS nativo dei DTM provinciali TN e BZ. */
proj4.defs('EPSG:25832', '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs');

const toUtm = proj4('EPSG:3857', 'EPSG:25832');
const fromUtm = proj4('EPSG:25832', 'EPSG:3857');

export const m3857ToUtm32 = (x: number, y: number): [number, number] => toUtm.forward([x, y]) as [number, number];
export const utm32To3857 = (e: number, n: number): [number, number] => fromUtm.forward([e, n]) as [number, number];
