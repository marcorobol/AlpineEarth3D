/**
 * Web Worker dell'importazione: decompressione e lettura dei file fuori dal thread della mappa, che resta fluida
 * anche con archivi di migliaia di attività. Messaggi: { files } → { type: 'progress' } … { type: 'done' | 'error' }.
 */
import { importFiles } from './importer';

// Tipi minimi del contesto del worker (la configurazione TypeScript del progetto usa le librerie DOM).
const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<{ files: File[] }>) => void) | null };

ctx.onmessage = async (e: MessageEvent<{ files: File[] }>) => {
  try {
    let last = 0;
    const result = await importFiles(e.data.files, (done, total) => {
      const now = Date.now();
      if (done === total || now - last > 100) {
        last = now;
        ctx.postMessage({ type: 'progress', done, total });
      }
    });
    ctx.postMessage({ type: 'done', result });
  } catch (err) {
    ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
