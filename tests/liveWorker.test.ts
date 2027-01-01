import { describe, expect, it } from 'vitest';
import { lengthKm, parsePoint, segments, type LivePoint } from '../src/live/track';
import { handleLive, serve } from '../worker/live';

const NOW = Date.parse('2027-01-02T10:00:00Z');

describe('punti in diretta', () => {
  it('accetta i parametri di GPSLogger e scarta quelli assurdi', () => {
    const q = (s: string) => parsePoint(new URLSearchParams(s), NOW);
    expect(q('lat=46.5&lon=11.3&time=2027-01-02T09:59:00Z&alt=1500.6')).toEqual([NOW - 60_000, 46.5, 11.3, 1501]);
    expect(q('lat=46.5&lon=11.3&time=2027-01-02T09:59:00Z&alt=')?.[3]).toBeNull();
    for (const bad of ['lat=99&lon=1&time=2027-01-02T09:59:00Z', 'lat=46&lon=11&time=ieri', 'lat=46&lon=11&time=2026-12-01T00:00:00Z', 'lon=11&time=2027-01-02T09:59:00Z']) expect(q(bad)).toBeNull();
  });
  it('divide i tratti dopo una lunga pausa', () => {
    const points: LivePoint[] = [[0, 46, 11, null], [60_000, 46.01, 11, null], [10 * 3_600_000, 47, 11, null]];
    expect(segments(points).map((s) => s.length)).toEqual([2, 1]);
    expect(lengthKm(points)).toBeCloseTo(1.11, 2);
  });
});

describe('/live', () => {
  const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io', LIVE_KEY: 'chiave-di-prova', LIVE: { idFromName: () => 1, get: () => ({ fetch: async () => new Response('ok') }) } };
  const req = (path: string, init?: RequestInit) => new Request(`https://w.example${path}`, init);
  it('chiede la chiave per scrivere e condividere, non per guardare', async () => {
    expect((await handleLive(req('/live/point?lat=1'), ENV)).status).toBe(401);
    expect((await handleLive(req('/live/share', { method: 'POST', headers: { Authorization: 'Bearer altra' } }), ENV)).status).toBe(401);
    expect((await handleLive(req('/live/point?k=chiave-di-prova'), ENV)).status).toBe(200);
    expect((await handleLive(req('/live/share', { method: 'POST', headers: { Authorization: 'Bearer chiave-di-prova' } }), ENV)).status).toBe(200);
    expect((await handleLive(req(`/live/view/${'a'.repeat(32)}`), ENV)).status).toBe(200);
  });
  it('non risponde se non è configurata', async () => {
    expect((await handleLive(req('/live/point'), { ALLOWED_ORIGINS: '' })).status).toBe(503);
  });
  it('registra i punti a blocchi, scartando quelli non validi', async () => {
    const written: unknown[] = [];
    const sql = { exec: (q: string, ...v: unknown[]) => (q.startsWith('INSERT') && written.push(v), { toArray: () => [] }) };
    const res = serve(req('/live/points', { method: 'POST' }), sql, NOW, [[NOW - 1000, 46, 11, 1500], ['x'], [NOW, 99, 11, null]]);
    expect(await res.json()).toEqual({ ok: true, presi: 1 });
    expect(written).toEqual([[NOW - 1000, 46, 11, 1500]]);
    expect(serve(req('/live/points', { method: 'POST' }), sql, NOW, 'no').status).toBe(400);
  });
  it('un link inesistente o un percorso sbagliato danno 404', () => {
    const sql = { exec: () => ({ toArray: () => [] }) };
    expect(serve(req(`/live/view/${'a'.repeat(32)}`), sql, NOW).status).toBe(404);
    expect(serve(req('/live/altro'), sql, NOW).status).toBe(404);
  });
});
