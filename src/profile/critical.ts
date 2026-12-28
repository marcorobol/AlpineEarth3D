/** Punti del percorso che ricadono nelle situazioni descritte dal bollettino (pendenza, esposizione, quota). Puro. */
import type { Hazard, RegionReport } from '../avalanche/bulletin';

/** Sotto questa pendenza il punto non si segna (i lastroni si staccano in genere oltre i 30°). */
export const CRITICAL_SLOPE = 30;
/** «Limite del bosco» nel bollettino: quota indicativa usata qui (ipotesi nostra, il bollettino non la dà). */
export const TREELINE_M = 2000;

const SECTORS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const value = (b?: string): number | undefined => (b === undefined ? undefined : b === 'treeline' ? TREELINE_M : Number(b));

export interface TerrainSample {
  elevation: number | null;
  slope: number | null;
  aspect: number | null;
}

export function matches(t: TerrainSample, h: Hazard): boolean {
  if (t.elevation === null || t.slope === null || t.aspect === null || t.slope < CRITICAL_SLOPE) return false;
  const low = value(h.lower);
  const high = value(h.upper);
  if ((low !== undefined && t.elevation < low) || (high !== undefined && t.elevation > high)) return false;
  return !h.aspects.length || h.aspects.includes(SECTORS[Math.round(t.aspect / 45) % 8]);
}

/** Per ogni campione, i problemi del bollettino della sua zona che lo riguardano (vuoto: nessuno). */
export const criticalProblems = (t: TerrainSample, report: RegionReport | undefined): string[] => (report ? [...new Set(report.hazards.filter((h) => matches(t, h)).map((h) => h.label))] : []);
