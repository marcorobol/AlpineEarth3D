/** Apertura di un punto in altre app: collegamenti e file GPX. Le coordinate escono dall'app solo al tocco. */

export interface AppLink {
  label: string;
  url: string;
}

/** `android`: l'indirizzo `geo:` apre la scelta fra le app di mappe installate (altrove non è gestito). */
export function appLinks(lat: number, lng: number, android: boolean): AppLink[] {
  const at = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  return [
    { label: 'Google Maps', url: `https://www.google.com/maps/search/?api=1&query=${at}` },
    { label: 'Apple Maps', url: `https://maps.apple.com/?ll=${at}&q=${at}` },
    ...(android ? [{ label: 'Altre app', url: `geo:${at}?q=${at}` }] : []),
  ];
}

const xml = (s: string): string => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX con un solo punto (`wpt`). */
export function waypointGpx(lat: number, lng: number, name: string, elevation: number | null): string {
  const ele = elevation === null ? '' : `<ele>${Math.round(elevation)}</ele>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Alpine Earth 3D" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${lat.toFixed(5)}" lon="${lng.toFixed(5)}">${ele}<name>${xml(name)}</name></wpt></gpx>\n`;
}

/** Menu di condivisione col file dove si può, altrimenti si scarica. */
export async function sendGpx(gpx: string, filename: string): Promise<void> {
  const file = new File([gpx], filename, { type: 'application/gpx+xml' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      // Condivisione rifiutata (tipo di file non ammesso): si scarica.
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
