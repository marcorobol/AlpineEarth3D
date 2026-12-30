import { describe, expect, it } from 'vitest';
import { cacheKey } from '../src/sw/policy';
import { savedTrack, trackThumb } from '../src/offline/route';
import { cropAround } from '../src/offline/thumb';
import { swCacheKey, cacheKeyOf, keysToDelete, recordCacheKeys } from '../src/offline/zones';

describe('aree salvate', () => {
  it('toglie solo le tessere che nessun\'altra area usa', () => {
    const r = keysToDelete(['a', 'b', 'c', 'c'], [['b'], ['x', 'c']]);
    expect(r.remove).toEqual(['a']);
    expect(r.shared).toBe(2);
  });
  it('senza altre aree toglie tutto', () => {
    expect(keysToDelete(['a', 'b'], []).remove).toEqual(['a', 'b']);
  });
  it('chiave di cache: solo le richieste che il service worker salva, con l\'intervallo per gli archivi', () => {
    expect(cacheKeyOf('https://tiles.mapterhorn.com/12/1/2.webp')).toBe('https://tiles.mapterhorn.com/12/1/2.webp');
    expect(cacheKeyOf('data:image/png;base64,xx')).toBeNull();
    const withRange = cacheKeyOf('https://tiles.mapterhorn.com/a.pmtiles', { headers: { Range: 'bytes=0-99' } });
    expect(withRange).toContain('ae3d-range=bytes%3D0-99');
    expect(cacheKeyOf('https://tiles.mapterhorn.com/12/1/2.webp', { method: 'POST' })).toBeNull();
  });
  it('la chiave coincide con quella del service worker', () => {
    for (const [u, r] of [['https://a.workers.dev/dem/x.pmtiles', 'bytes=0-511'], ['https://a.workers.dev/dem/x.pmtiles#h', 'bytes= 5-9'], ['https://tiles.mapterhorn.com/1/2/3.webp', null]] as const)
      expect(swCacheKey(u, r)).toBe(cacheKey(u, r));
  });
  it('registra le richieste e poi ripristina fetch', async () => {
    const seen: string[] = [];
    const base = globalThis.fetch;
    globalThis.fetch = (async (u: RequestInfo | URL) => (seen.push(String(u)), new Response('ok'))) as typeof fetch;
    const before = globalThis.fetch;
    const rec = recordCacheKeys();
    await fetch('https://tiles.mapterhorn.com/1/2/3.webp');
    await fetch('data:text/plain,no');
    const keys = rec.stop();
    expect(keys).toEqual(['https://tiles.mapterhorn.com/1/2/3.webp']);
    expect(globalThis.fetch).toBe(before);
    expect(seen).toHaveLength(2);
    globalThis.fetch = base;
  });
});

describe('percorso di un\'area salvata', () => {
  it('tiene il primo ramo, con coordinate a 5 decimali, e ne disegna l\'anteprima', () => {
    const t = savedTrack([[[11.1234567, 46.1], [11.2, 46.2]], [[1, 1], [2, 2]]], 'Cima', 'https://www.camptocamp.org/routes/1');
    expect(t).toEqual({ name: 'Cima', coords: [[11.12346, 46.1], [11.2, 46.2]], source: 'https://www.camptocamp.org/routes/1' });
    expect(decodeURIComponent(trackThumb(t!.coords))).toContain('<polyline points="');
    expect(savedTrack([], 'x')).toBeUndefined();
  });
});

describe('ritaglio dell\'anteprima', () => {
  it('attorno al percorso, nelle proporzioni della miniatura e dentro la mappa', () => {
    const r = cropAround([{ x: 500, y: 100 }, { x: 500, y: 500 }], 1280, 800);
    expect(r.w / r.h).toBeCloseTo(192 / 132);
    expect(r.h).toBeCloseTo(500);
    expect(r.y).toBe(50);
    const edge = cropAround([{ x: 0, y: 0 }, { x: 10, y: 10 }], 390, 780);
    expect([edge.x, edge.y, edge.w]).toEqual([0, 0, 192]);
  });
});
