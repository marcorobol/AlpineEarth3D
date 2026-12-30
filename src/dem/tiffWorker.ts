/**
 * Worker di decodifica dei TIFF, nostro al posto di quello di `geotiff`: il suo è un testo già impacchettato che porta
 * con sé `lerc` (Apache-2.0, incompatibile con la GPL-2.0 dell'app). Questo si compila dai sorgenti, dove `lerc` è
 * sostituito (scripts/vite/licenses.ts). Stessi messaggi di `geotiff/dist-module/worker/decoder.js` (MIT), che non si
 * può importare così com'è: il pacchetto si dichiara senza effetti collaterali e la build lo scartava.
 */
import { getDecoder } from '../../node_modules/geotiff/dist-module/compression/index.js';

interface Job {
  compression: number;
  decoderParameters: unknown;
  buffer: ArrayBuffer;
  jobId: number;
}

const scope = globalThis as unknown as { addEventListener(type: 'message', run: (e: MessageEvent<Job>) => void): void; postMessage(message: unknown, transfer?: Transferable[]): void };

scope.addEventListener('message', (e) => {
  const { compression, decoderParameters, buffer, ...extra } = e.data;
  void (async () => {
    try {
      const decoder = await (getDecoder as (c: number, p: unknown) => Promise<{ decode(b: ArrayBuffer): Promise<ArrayBuffer> }>)(compression, decoderParameters);
      const decoded = await decoder.decode(buffer);
      scope.postMessage({ decoded, ...extra }, [decoded]);
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : String(error), ...extra });
    }
  })();
});
