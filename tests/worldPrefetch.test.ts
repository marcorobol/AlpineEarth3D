import { describe, expect, it } from 'vitest';
import { prefetchWorld, WORLD_PREFETCH_KEY, worldTileUrls } from '../src/map/worldPrefetch';

const TPL = 'https://t.example/{z}/{y}/{x}.jpg';

describe('worldTileUrls', () => {
  it('z0–z4 sono 341 tessere, senza doppioni, con z/y/x al posto giusto', () => {
    const urls = worldTileUrls(TPL);
    expect(urls).toHaveLength(341);
    expect(new Set(urls).size).toBe(341);
    expect(urls[0]).toBe('https://t.example/0/0/0.jpg');
    expect(urls).toContain('https://t.example/4/15/15.jpg');
    expect(urls).not.toContain('https://t.example/5/0/0.jpg');
  });
});

describe('prefetchWorld', () => {
  const make = (over: Partial<Parameters<typeof prefetchWorld>[1]> = {}) => {
    const store = new Map<string, string>();
    const calls: string[] = [];
    const env = {
      fetch: (async (u: string) => { calls.push(u); return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }; }) as unknown as typeof fetch,
      storage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
      saveData: false,
      idle: (fn: () => void) => void fn(),
      ...over,
    };
    return { env, store, calls };
  };

  it('scarica tutte le tessere una volta e lo segna', async () => {
    const { env, store, calls } = make();
    expect(await prefetchWorld(TPL, env)).toBe(341);
    expect(calls).toHaveLength(341);
    expect(store.has(WORLD_PREFETCH_KEY)).toBe(true);
    expect(await prefetchWorld(TPL, env)).toBe(0);
    expect(calls).toHaveLength(341);
  });

  it('con il risparmio dati non scarica nulla', async () => {
    const { env, calls } = make({ saveData: true });
    expect(await prefetchWorld(TPL, env)).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('se molte richieste falliscono non lo segna come fatto', async () => {
    const { env, store } = make({ fetch: (async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })) as unknown as typeof fetch });
    await prefetchWorld(TPL, env);
    expect(store.has(WORLD_PREFETCH_KEY)).toBe(false);
  });
});
