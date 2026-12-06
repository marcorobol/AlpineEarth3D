/**
 * Area servita da "Satellite del giorno" (lon/lat): tutto l'arco alpino, da Nizza a Vienna.
 * Condivisa dal Worker (rifiuta le tessere fuori area) e dal sito (bounds della fonte).
 * Area più grande non vuol dire più quota consumata: conta quante viste nuove si aprono.
 */
export const S2_REGION: [west: number, south: number, east: number, north: number] = [4.9, 43.6, 16.6, 48.3];
export const S2_REGION_LABEL = 'arco alpino';
