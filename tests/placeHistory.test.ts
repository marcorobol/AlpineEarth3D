import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/config/sources';
import { HISTORY_KEY, PlaceHistory, entryFromPlace, entryFromResult, entryTarget, parseHistory, type HistoryEntry } from '../src/search/history';

/** localStorage finto in memoria. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const seed = PLACES.map(entryFromPlace);
const carega = entryFromResult({ name: 'Cima Carega', detail: 'Cima, Verona', center: [11.13009, 45.72396], zoom: 14 });
const ids = (h: PlaceHistory) => h.entries().map((e) => e.id);

describe('PlaceHistory', () => {
  it('alla prima apertura contiene i luoghi del prototipo, Piccole Dolomiti compreso', () => {
    const h = new PlaceHistory(memoryStorage(), seed);
    expect(ids(h)).toEqual(PLACES.map((p) => `place:${p.id}`));
    expect(h.entries().map((e) => e.name)).toContain('Piccole Dolomiti');
  });

  it('mette in cima la voce scelta e la salva', () => {
    const s = memoryStorage();
    const h = new PlaceHistory(s, seed);
    h.add(carega);
    expect(ids(h)[0]).toBe(carega.id);
    expect(ids(h).slice(1)).toEqual(seed.map((e) => e.id));
    expect(ids(new PlaceHistory(s, []))).toEqual(ids(h));
  });

  it('un luogo scelto di nuovo sale in cima senza doppioni', () => {
    const h = new PlaceHistory(memoryStorage(), seed);
    const etna = seed.find((e) => e.id === 'place:etna') as HistoryEntry;
    h.add(etna);
    expect(ids(h)[0]).toBe('place:etna');
    expect(ids(h).filter((id) => id === 'place:etna')).toHaveLength(1);
    expect(ids(h)).toHaveLength(seed.length);
    // Stesso risultato di ricerca con coordinate quasi uguali (sotto i ~10 m): stessa voce.
    h.add(carega);
    h.add(entryFromResult({ name: 'Cima Carega', detail: 'Cima', center: [11.130092, 45.723961], zoom: 14 }));
    expect(ids(h).filter((id) => id === carega.id)).toHaveLength(1);
    expect(h.entries()[0].detail).toBe('Cima');
  });

  it('non supera il massimo: le voci più vecchie escono in fondo', () => {
    const h = new PlaceHistory(memoryStorage(), seed, 5);
    expect(h.entries()).toHaveLength(5);
    for (let i = 0; i < 8; i++) h.add({ id: `p${i}`, name: `P${i}`, detail: '', center: [11, 46], zoom: 12 });
    expect(ids(h)).toEqual(['p7', 'p6', 'p5', 'p4', 'p3']);
  });

  it('rimuove una voce; la lista svuotata resta vuota alla riapertura', () => {
    const s = memoryStorage();
    const h = new PlaceHistory(s, seed);
    h.remove('place:sella');
    expect(ids(h)).not.toContain('place:sella');
    for (const id of ids(h)) h.remove(id);
    expect(h.entries()).toEqual([]);
    expect(new PlaceHistory(s, seed).entries()).toEqual([]);
  });

  it('dati salvati illeggibili: riparte dai luoghi del prototipo', () => {
    for (const raw of ['{rotto', '"testo"', '{"a":1}', 'null']) {
      expect(ids(new PlaceHistory(memoryStorage({ [HISTORY_KEY]: raw }), seed))).toEqual(seed.map((e) => e.id));
    }
  });

  it('scarta solo le voci non valide e i doppioni', () => {
    const raw = JSON.stringify([
      carega,
      { id: 'x', name: 'Senza centro', detail: '', zoom: 12 },
      { id: 'y', name: 'Fuori dal mondo', detail: '', center: [200, 46], zoom: 12 },
      { id: 'z', name: 'Zoom testo', detail: '', center: [11, 46], zoom: '12' },
      carega,
      'stringa',
    ]);
    expect(parseHistory(raw)).toEqual([carega]);
  });

  it('storage che lancia errori: funziona in memoria', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloccato');
      },
      setItem: () => {
        throw new Error('pieno');
      },
    };
    const h = new PlaceHistory(broken, seed);
    h.add(carega);
    expect(ids(h)[0]).toBe(carega.id);
    expect(ids(new PlaceHistory(null, seed))).toEqual(seed.map((e) => e.id));
  });
});

describe('entryTarget', () => {
  it('per i luoghi del prototipo vola con i dati attuali e la vista scelta', () => {
    const old = { ...entryFromPlace(PLACES[0]), zoom: 3 };
    expect(entryTarget(old, PLACES)).toBe(PLACES[0]);
  });

  it('un luogo del prototipo tolto dal codice resta con la sua vista salvata', () => {
    const gone: HistoryEntry = { id: 'place:vecchio', name: 'Vecchio', detail: 'Dolomiti', center: [11.7, 46.5], zoom: 13, pitch: 60, bearing: 10 };
    expect(entryTarget(gone, PLACES)).toEqual({ name: 'Vecchio', detail: 'Dolomiti', center: [11.7, 46.5], zoom: 13, pitch: 60, bearing: 10 });
  });

  it('i risultati di ricerca non hanno una vista propria', () => {
    expect(entryTarget(carega, PLACES)).toEqual({ name: 'Cima Carega', detail: 'Cima, Verona', center: [11.13009, 45.72396], zoom: 14 });
  });
});
