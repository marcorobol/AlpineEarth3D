import proj4 from 'proj4';

/** ETRS89 / UTM 32N, CRS nativo dei DTM provinciali TN e BZ. */
proj4.defs('EPSG:25832', '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs');

const toUtm = proj4('EPSG:3857', 'EPSG:25832');
const fromUtm = proj4('EPSG:25832', 'EPSG:3857');

export const m3857ToUtm32 = (x: number, y: number): [number, number] => toUtm.forward([x, y]) as [number, number];

/** ETRS89 / UTM 33N: CRS del DTM norvegese (Kartverket). */
proj4.defs('EPSG:25833', '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs');
const toUtm33 = proj4('EPSG:3857', 'EPSG:25833');
export const m3857ToUtm33 = (x: number, y: number): [number, number] => toUtm33.forward([x, y]) as [number, number];

export type UtmCrs = 'EPSG:25832' | 'EPSG:25833';
export const m3857ToUtm = (crs: UtmCrs): ((x: number, y: number) => [number, number]) => (crs === 'EPSG:25833' ? m3857ToUtm33 : m3857ToUtm32);
export const utm32To3857 = (e: number, n: number): [number, number] => fromUtm.forward([e, n]) as [number, number];

/** CH1903+ / LV95 (swisstopo): somerc su Bessel con parametri di trasformazione a 3 parametri, ~1 m di precisione (a Berna <1 cm). */
proj4.defs(
  'EPSG:2056',
  '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs',
);
const toLv95 = proj4('EPSG:3857', 'EPSG:2056');
export const m3857ToLv95 = (x: number, y: number): [number, number] => toLv95.forward([x, y]) as [number, number];
