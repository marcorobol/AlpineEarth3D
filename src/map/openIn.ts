/** Apertura di un punto in altre app: collegamenti e file GPX. Le coordinate escono dall'app solo al tocco. */

/** `geo:` apre la scelta fra le app di mappe installate: lo gestisce Android, non iOS né i computer. */
export const geoUrl = (lat: number, lng: number): string => `geo:${lat.toFixed(5)},${lng.toFixed(5)}?q=${lat.toFixed(5)},${lng.toFixed(5)}`;

/** Dove `geo:` non c'è, al menu di condivisione si passa un collegamento web, che le app di mappe sanno aprire. */
export const webMapUrl = (lat: number, lng: number): string => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lng.toFixed(5)}`;

const xml = (s: string): string => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX con un solo punto (`wpt`). */
export function waypointGpx(lat: number, lng: number, name: string, elevation: number | null): string {
  const ele = elevation === null ? '' : `<ele>${Math.round(elevation)}</ele>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Alpine Earth 3D" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${lat.toFixed(5)}" lon="${lng.toFixed(5)}">${ele}<name>${xml(name)}</name></wpt></gpx>\n`;
}

export function downloadGpx(gpx: string, filename: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
