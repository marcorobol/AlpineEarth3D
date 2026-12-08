/**
 * Zone del DSM Trentino pubblicate come archivi PMTiles nel bucket R2 (scelte dall'utente il 2026-12-06).
 * Condiviso da script (download e tessere), app e Worker (elenco degli archivi ammessi).
 *
 * bbox [ovest, sud, est, nord] in gradi; i fogli fuori provincia (Veneto, Alto Adige) rispondono 404
 * e restano vuoti. maxzoom 17 (~0,8 m/px) sulle aree grandi per contenere gli archivi. `parts` > 1
 * divide la zona in fasce est-ovest con un foglio di sovrapposizione: wrangler carica al più 315 MB
 * per file (misurato: Sella a z18 = 381 MB).
 */
import { TN_DSM_REGION } from './tnDsmRegion';
import { TN_DTM_REGION } from './tnDtmRegion';

export interface DsmZone {
  id: string;
  label: string;
  bbox: [number, number, number, number];
  maxzoom: 16 | 17 | 18;
  parts: number;
}

/**
 * Dal 2026-12-08 (decisione dell'utente) resta solo Sella-Pordoi-Canazei, l'unica zona tenuta a piena risoluzione
 * (z18, ~0,41 m per pixel: il passo 0,5 m dei fogli si vede), come confronto con il dato regionale z16. Marmolada,
 * Catinaccio e Pale tolti dall'app e dal Worker (archivi DSM e DTM da cancellare da R2 alla pubblicazione).
 */
export const TN_DSM_ZONES: DsmZone[] = [{ id: 'tn-dsm-sella', label: 'Sella, Pordoi e Canazei', bbox: [11.75, 46.46, 11.83, 46.5], maxzoom: 18, parts: 2 }];

/** Identificativi degli archivi di una zona: `<id>` oppure `<id>-1`, `<id>-2`, ... */
export const zoneArchiveIds = (z: DsmZone): string[] => (z.parts === 1 ? [z.id] : Array.from({ length: z.parts }, (_, i) => `${z.id}-${i + 1}`));

/**
 * Tutto il Trentino a z16 (~1,6 m/px), sotto le zone a piena risoluzione: archivi generati da
 * scripts/pack-tn-region.ts (elenco in tnDsmRegion.ts). Decisione dell'utente, 2026-12-06.
 */
export interface RegionArchive {
  id: string;
  bbox: [number, number, number, number];
  blocks: string[];
  maxzoom: 16;
  /** Formato delle tessere: 'webp' = compatto (quote a 10 cm, WebP senza perdita). */
  format: 'png' | 'webp';
}
const region = (list: { id: string; bbox: [number, number, number, number]; blocks: string[]; format?: 'png' | 'webp' }[]): RegionArchive[] =>
  list.map((a) => ({ id: a.id, bbox: a.bbox, blocks: a.blocks, maxzoom: 16 as const, format: a.format ?? 'png' }));
export const TN_DSM_REGION_ARCHIVES = region(TN_DSM_REGION);

/** DTM di tutto il Trentino a z16 (terreno nudo, "Alta definizione"), stessa struttura (decisione dell'utente, 2026-12-08). */
export const TN_DTM_REGION_ARCHIVES = region(TN_DTM_REGION);

/**
 * DTM Trentino 0,5 m (terreno nudo) delle stesse zone, per "Alta definizione": stessi riquadri,
 * zoom e parti del DSM, id `tn-dtm-…` (download autorizzato dall'utente il 2026-12-07).
 */
export const dtmArchiveIds = (z: DsmZone): string[] => zoneArchiveIds(z).map((id) => id.replace('tn-dsm-', 'tn-dtm-'));

/** Archivi DEM serviti dal Worker su `/dem/<id>.pmtiles` (DSM delle zone e della provincia, DTM delle zone). */
export const TN_DSM_ARCHIVES: string[] = [
  ...TN_DSM_ZONES.flatMap(zoneArchiveIds),
  ...TN_DSM_REGION_ARCHIVES.map((a) => a.id),
  ...TN_DSM_ZONES.flatMap(dtmArchiveIds),
  ...TN_DTM_REGION_ARCHIVES.map((a) => a.id),
];
