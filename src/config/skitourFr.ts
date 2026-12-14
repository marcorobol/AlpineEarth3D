/**
 * Tracce dei topo di scialpinismo di skitour.fr (tutti i massicci: Francia, Svizzera, Italia, ...): archivio PMTiles
 * vettoriale generato da scripts/skitour/fetch_topos.py + scripts/build-skitour-tiles.ts e servito dal Worker su
 * `/dem/<id>.pmtiles`. Dati collaborativi CC BY-SA 4.0 di skitour.fr e autori (https://skitour.fr/api/).
 */
export const SKITOUR_FR_ARCHIVE = 'skitour-topos';

/**
 * Itinerari di scialpinismo di Camptocamp.org (Alpi e Lyngen): archivio PMTiles vettoriale generato da
 * scripts/c2c/fetch_skitours.py + scripts/build-c2c-tiles.ts e servito dal Worker come gli altri.
 * Testo e dati CC BY-SA 3.0, coordinate anche ODbL.
 */
export const C2C_SKITOURS_ARCHIVE = 'c2c-skitours';

/** Itinerari di alpinismo di Camptocamp.org, stessa procedura (scripts/c2c/fetch_skitours.py --act mountain_climbing). */
export const C2C_ALPINE_ARCHIVE = 'c2c-alpine';
