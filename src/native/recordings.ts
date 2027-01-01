/**
 * Le registrazioni fatte con l'app, complete (in «Le mie attività» resta la traccia semplificata): si conservano per
 * esportarle in GPX o caricarle più tardi. IndexedDB, solo su questo dispositivo.
 */
export interface Recording {
  /** Istante di partenza (ms). */
  id: number;
  name: string;
  km: number;
  gpx: string;
}

const DB = 'ae3d-recordings';
const STORE = 'recordings';

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export const saveRecording = (r: Recording): Promise<unknown> => run('readwrite', (s) => s.put(r));
export const deleteRecording = (id: number): Promise<unknown> => run('readwrite', (s) => s.delete(id));
/** Le più recenti prima. */
export const listRecordings = async (): Promise<Recording[]> => (await run<Recording[]>('readonly', (s) => s.getAll() as IDBRequest<Recording[]>)).sort((a, b) => b.id - a.id);

/** Nome di file senza caratteri che i telefoni rifiutano. */
export const fileName = (name: string): string => `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'uscita'}.gpx`;
