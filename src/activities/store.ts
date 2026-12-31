/**
 * Attività importate da file, salvate solo in questo browser (IndexedDB: un archivio completo può contare
 * migliaia di attività, troppo per i circa 5 MB di localStorage). Sono file dell'utente, non dati ottenuti
 * tramite l'API Strava: il limite di 7 giorni della API Policy non si applica. Restano finché l'utente non le
 * elimina ("Elimina le attività importate") o non cancella i dati del sito.
 */
import type { ImportedActivity } from './importer';

export interface ActivityStore<T extends ImportedActivity = ImportedActivity> {
  all(): Promise<T[]>;
  putMany(list: T[]): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

export const DB_NAME = 'ae3d-my-activities';
const STORE = 'activities';

/**
 * Unisce le attività nuove a quelle salvate. Stesso id (stessa ora di partenza) = stessa attività: vince la nuova,
 * ma tiene id Strava e nome dalla vecchia se la nuova non li ha (es. GPX singolo dopo l'archivio con activities.csv).
 */
export function mergeActivities(existing: Map<string, ImportedActivity>, incoming: ImportedActivity[]): { merged: ImportedActivity[]; added: number; updated: number } {
  const merged: ImportedActivity[] = [];
  let added = 0;
  let updated = 0;
  const seen = new Set<string>();
  for (const a of incoming) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const old = existing.get(a.id);
    if (!old) {
      added++;
      merged.push(a);
      continue;
    }
    updated++;
    const keepOld = old.stravaId !== undefined && a.stravaId === undefined;
    const next = keepOld ? { ...a, stravaId: old.stravaId, name: old.name, sport: old.sport, distanceM: old.distanceM, gainM: old.gainM, movingS: old.movingS } : a;
    merged.push(old.sportByUser ? { ...next, sport: old.sport, sportByUser: true } : next);
  }
  return { merged, added, updated };
}

/** Attività più recenti prima. */
export function sortActivities(list: ImportedActivity[]): ImportedActivity[] {
  return [...list].sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : a.id < b.id ? -1 : 1));
}

/** Spazio occupato stimato (caratteri JSON), per il pannello e le misure. */
export function approxSize(list: ImportedActivity[]): number {
  let n = 0;
  for (const a of list) n += JSON.stringify(a).length;
  return n;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error('salvataggio interrotto'));
  });
}

export class IdbActivityStore<T extends ImportedActivity = ImportedActivity> implements ActivityStore<T> {
  private db?: Promise<IDBDatabase>;

  constructor(
    private readonly factory: IDBFactory = indexedDB,
    private readonly name = DB_NAME,
  ) {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((res, rej) => {
      const r = this.factory.open(this.name, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this.db;
  }

  async all(): Promise<T[]> {
    const db = await this.open();
    return req(db.transaction(STORE, 'readonly').objectStore(STORE).getAll() as IDBRequest<T[]>);
  }

  async putMany(list: T[]): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE, 'readwrite');
    const s = tx.objectStore(STORE);
    for (const a of list) s.put(a);
    await done(tx);
  }

  async delete(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    await done(tx);
  }

  async clear(): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    await done(tx);
  }
}

/** In memoria: test e browser senza IndexedDB (le attività durano fino alla chiusura della pagina). */
export class MemoryActivityStore<T extends ImportedActivity = ImportedActivity> implements ActivityStore<T> {
  readonly m = new Map<string, T>();
  async all(): Promise<T[]> {
    return [...this.m.values()].map((a) => ({ ...a }));
  }
  async putMany(list: T[]): Promise<void> {
    for (const a of list) this.m.set(a.id, { ...a });
  }
  async delete(id: string): Promise<void> {
    this.m.delete(id);
  }
  async clear(): Promise<void> {
    this.m.clear();
  }
}
