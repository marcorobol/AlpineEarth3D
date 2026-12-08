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

/**
 * Codifica inversa di decodePolyline: [lng, lat] → polilinea Google (precisione 1e-5, circa 1 m). Usata per salvare
 * in poco spazio le tracce importate da file (src/activities/): circa 3–6 caratteri per punto.
 */
export function encodePolyline(coords: readonly (readonly number[])[], precision = 5): string {
  const factor = 10 ** precision;
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const put = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const c of coords) {
    const lat = Math.round(c[1] * factor);
    const lng = Math.round(c[0] * factor);
    put(lat - pLat);
    put(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}
