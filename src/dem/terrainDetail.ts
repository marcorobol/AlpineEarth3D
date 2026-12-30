import { HD_DEM, MAPTERHORN } from '../config/sources';
import { TN_REGION_LABEL } from './setup';
import { SWISS_DSM_ATTRIBUTION } from './swissDsm';

/**
 * Attribuzione di uno strato DEM HD, la stessa che compone l'attribuzione della sorgente del terreno (style.ts):
 * le attribuzioni citano solo gli strati che hanno dato pixel alle tessere a schermo.
 */
export function demLayerAttribution(id: string): string {
  if (id === MAPTERHORN.id) return MAPTERHORN.attribution;
  if (id.startsWith('ch-dsm')) return SWISS_DSM_ATTRIBUTION;
  if (id.startsWith('bz-dsm')) return HD_DEM.dsmAttribution;
  if (id.startsWith('bz-')) return HD_DEM.attribution;
  if (id.startsWith('no-')) return HD_DEM.no05.attribution;
  if (id.startsWith('tn-dsm')) return HD_DEM.tnDsm05.attribution;
  if (id.startsWith('tn-dtm')) return HD_DEM.tn05.attribution;
  throw new Error(`Strato DEM senza attribuzione: ${id}`);
}

const fmtRes = (m: number): string => `${m.toLocaleString('it-IT', { maximumFractionDigits: 1 })} m`;

/**
 * Riga "Terreno al centro" per uno strato DEM HD (Mapterhorn escluso): passo, da dove arrivano davvero le quote e se
 * il modello comprende edifici e alberi. Il LiDAR Trentino non si legge dal servizio provinciale ma da archivi
 * PMTiles ricavati dai fogli PAT (bucket R2, tramite il Worker) o dalla cartella locale di sviluppo (2026-12-12:
 * la barra diceva "dal servizio WCS provinciale" per gli archivi di tutta la provincia).
 */
export function hdTerrainDetail(layer: { id: string; label: string; resolutionM: number }): string {
  const dsm = layer.id.includes('dsm') ? ', con edifici e alberi' : '';
  const step = `passo ${fmtRes(layer.resolutionM)}`;
  if (layer.id.startsWith('ch-dsm')) return `${step}, da swisstopo, con edifici e alberi`;
  if (layer.id === HD_DEM.tn05.id || layer.id === HD_DEM.tnDsm05.id) return `${step}, LiDAR PAT 2014, cartella locale${dsm}`;
  const tn = [HD_DEM.tn05.label, HD_DEM.tnDsm05.label, TN_REGION_LABEL.dtm, TN_REGION_LABEL.dsm] as string[];
  if (tn.includes(layer.label)) return `${step}, LiDAR PAT 2014, copia in archivio${dsm}`;
  return `${step}, dal servizio WCS ${layer.id.startsWith('no-') ? 'di Kartverket' : 'provinciale'}${dsm}`;
}
