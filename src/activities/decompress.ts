/**
 * Decompressione con le API del browser (DecompressionStream, Baseline 2023; Node ≥ 21 per 'deflate-raw'):
 * nessuna libreria. 'gzip' per i file .gz dell'archivio Strava, 'deflate-raw' per le voci degli zip.
 */
export async function decompress(data: Uint8Array | Blob, format: 'gzip' | 'deflate-raw'): Promise<Uint8Array> {
  const blob = data instanceof Blob ? data : new Blob([data as Uint8Array<ArrayBuffer>]);
  const stream = blob.stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** I primi due byte 1f 8b identificano gzip (RFC 1952). */
export function isGzip(b: Uint8Array): boolean {
  return b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;
}

/** Toglie .gz finale se il contenuto è gzip, altrimenti restituisce i byte come sono. */
export async function maybeGunzip(b: Uint8Array): Promise<Uint8Array> {
  return isGzip(b) ? decompress(b, 'gzip') : b;
}
