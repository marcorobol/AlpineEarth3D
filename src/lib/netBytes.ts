import { importScriptInWorkers } from 'maplibre-gl';

/**
 * Dati scaricati dalla pagina, per il pannello delle misure. Si contano due cose:
 * - ogni `fetch`, nella pagina e nei worker di MapLibre (dove si scaricano le tessere vettoriali): dimensione da
 *   `Content-Length`, che i server danno anche alle altre origini; senza, si misura il corpo (già decompresso);
 * - i file caricati dalla pagina senza fetch (script, stili, caratteri), dalla Resource Timing.
 * Le tessere servite dalla memoria offline (service worker, intestazione x-ae3d-stored-at) non sono scaricate: si
 * contano a parte. Limiti: le intestazioni HTTP non si contano e le risposte dalla cache HTTP del browser sì (una
 * fetch non le distingue), quindi il valore si avvicina al "transferred" degli strumenti per sviluppatori ma non
 * coincide.
 */
export interface NetBytes {
  bytes: number;
  requests: number;
  /** Richieste servite dalla memoria offline, senza rete. */
  offline: number;
}

type Counter = NetBytes;

const CHANNEL = 'ae3d-net-bytes';

/**
 * Avvolge `fetch` di `scope` e somma i byte delle risposte. Autonoma (niente riferimenti esterni): il suo testo
 * viene eseguito anche nei worker di MapLibre, che poi mandano i totali sul BroadcastChannel.
 */
export function installFetchCounter(scope: typeof globalThis, channel: string | null): Counter {
  const total = { bytes: 0, requests: 0, offline: 0 };
  const original = scope.fetch.bind(scope);
  scope.fetch = async (...args: Parameters<typeof fetch>) => {
    const response = await original(...args);
    if (/^https?:/.test(response.url)) {
      total.requests++;
      // Stesso nome di src/sw/sw.ts (STORED_AT): copia dalla memoria offline.
      if (response.headers.has('x-ae3d-stored-at')) {
        total.offline++;
        return response;
      }
      // HEAD: `Content-Length` è la dimensione del file, ma il corpo non viene trasferito (il lettore dei file meteo la
      // chiede per ognuno: contata, dava 1004 MB contro 28 veri, segnalato il 2026-12-30).
      const [input, init] = args;
      const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
      if (method.toUpperCase() === 'HEAD') return response;
      const length = Number(response.headers.get('content-length'));
      if (length > 0) total.bytes += length;
      else if (response.type !== 'opaque' && response.body)
        response
          .clone()
          .arrayBuffer()
          .then((b) => (total.bytes += b.byteLength))
          .catch(() => undefined);
    }
    return response;
  };
  if (channel) {
    const ch = new BroadcastChannel(channel);
    const id = Math.random();
    let last = '';
    setInterval(() => {
      const msg = JSON.stringify({ id, ...total });
      if (msg !== last) ch.postMessage((last = msg));
    }, 1000);
  }
  return total;
}

export function trackNetBytes(): () => NetBytes {
  const page = installFetchCounter(globalThis, null);
  const workers = new Map<number, Counter>();
  if (typeof BroadcastChannel !== 'undefined') {
    new BroadcastChannel(CHANNEL).onmessage = (e: MessageEvent<string>) => {
      const { id, bytes, requests, offline } = JSON.parse(e.data) as Counter & { id: number };
      workers.set(id, { bytes, requests, offline });
    };
    const code = `(${installFetchCounter.toString()})(self, ${JSON.stringify(CHANNEL)});`;
    void importScriptInWorkers(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).catch((e: unknown) => console.warn('[misure] contatore nei worker non attivo', e));
  }
  // File senza fetch: script, stili, caratteri, immagini dell'interfaccia.
  const other = { bytes: 0, requests: 0, offline: 0 };
  if (typeof PerformanceObserver !== 'undefined')
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as PerformanceResourceTiming[]) {
        if (e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest') continue;
        other.requests++;
        // 0 se dalla cache (anche quella del service worker).
        other.bytes += e.transferSize;
      }
    }).observe({ type: 'resource', buffered: true });
  return () => {
    const all = [page, other, ...workers.values()];
    const sum = (k: keyof Counter) => all.reduce((s, c) => s + c[k], 0);
    return { bytes: sum('bytes'), requests: sum('requests'), offline: sum('offline') };
  };
}

/** "12,3 MB" (megabyte decimali, come gli strumenti per sviluppatori). */
export const fmtMB = (bytes: number): string => `${(bytes / 1e6).toLocaleString('it-IT', { maximumFractionDigits: bytes < 1e7 ? 1 : 0 })} MB`;
