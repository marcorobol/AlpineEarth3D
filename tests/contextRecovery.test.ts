import { describe, expect, it, vi } from 'vitest';
import { MIN_GAP_MS, reloadAfterContextLoss } from '../src/map/contextRecovery';

describe('memoria grafica persa', () => {
  it('ricarica, ma non in ciclo', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const reload = vi.fn();
    expect(reloadAfterContextLoss(store, reload, 1_000_000)).toBe(true);
    expect(reloadAfterContextLoss(store, reload, 1_000_000 + MIN_GAP_MS - 1)).toBe(false);
    expect(reloadAfterContextLoss(store, reload, 1_000_000 + MIN_GAP_MS)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
