/**
 * Decodifica delle polilinee codificate Google ("encoded polyline algorithm format"), il formato di
 * `map.summary_polyline` delle attività Strava (developers.strava.com/docs, verificato 2026-12-08). Precisione 1e-5.
 * Restituisce [lng, lat] come GeoJSON. Stringhe troncate o non valide: i punti completi letti fin lì.
 */
export function decodePolyline(str: string, precision = 5): [number, number][] {
  const factor = 10 ** precision;
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (i >= str.length) return null;
      const b = str.charCodeAt(i++) - 63;
      if (b < 0 || b > 63) return null;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) break;
      if (shift > 30) return null;
    }
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    const dLat = next();
    const dLng = dLat === null ? null : next();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    out.push([lng / factor, lat / factor]);
  }
  return out;
}
