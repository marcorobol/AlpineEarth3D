/**
 * Traccia letta da un file (GPX, TCX, FIT) prima della semplificazione. Punti come [lng, lat, quota m, tempo ms];
 * quota e tempo valgono NaN se il file non li ha.
 */
export type TrackPoint = [number, number, number, number];

export interface RawTrack {
  points: TrackPoint[];
  name?: string;
  /** Sport come scritto nel file (GPX <type>, TCX Sport, FIT sport/sub_sport già tradotti): da normalizzare. */
  sport?: string;
  /** Dati riassuntivi scritti dal dispositivo (FIT session), se presenti. */
  summary?: { distanceM?: number; gainM?: number; movingS?: number; startMs?: number };
}

/** Coordinate plausibili (scarta 0,0 dei GPS senza fix e valori fuori intervallo). */
export function validLngLat(lng: number, lat: number): boolean {
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lng === 0 && lat === 0);
}
