/**
 * Area servita da "Satellite del giorno" (lon/lat): tutto il mondo nei limiti della proiezione Web
 * Mercator (dal 2026-12-07, prima l'arco alpino). Condivisa dal Worker (rifiuta le tessere fuori area)
 * e dal sito (bounds della fonte). Area più grande non vuol dire più quota consumata: conta quante
 * viste nuove si aprono.
 */
export const S2_REGION: [west: number, south: number, east: number, north: number] = [-180, -85.05, 180, 85.05];
export const S2_REGION_LABEL = 'area servita';
