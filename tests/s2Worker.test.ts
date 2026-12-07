import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleS2, parseS2Path, processBody, PROCESS_URL, resetTokenCache, tileBbox3857, TOKEN_URL } from '../worker/s2';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io', CDSE_CLIENT_ID: 'id', CDSE_CLIENT_SECRET: 'secret' };
const TODAY = new Date('2026-12-06T12:00:00Z');
// Sella, z13: x=4364, y=2897
const SELLA = '/s2/2026-12-05/13/4364/2897.png?v=2';
const req = (path: string, origin: string | null = 'https://marcorobol.github.io') =>
  new Request(`https://w.dev${path}`, { headers: origin ? { Origin: origin } : {} });

function fakeFetch(processStatus = 200) {
  return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    void _init;
    if (String(url) === TOKEN_URL) return Response.json({ access_token: 'tok', expires_in: 600 });
    if (String(url) === PROCESS_URL) return new Response(processStatus === 200 ? 'PNG' : 'err', { status: processStatus });
    throw new Error(`inatteso ${url}`);
  });
}

beforeEach(() => resetTokenCache());

describe('parseS2Path', () => {
  it('accepts the whole Alpine arc (Zermatt)', () => {
    expect(parseS2Path('/s2/2026-12-05/13/4272/2913.png', TODAY)).toEqual({ date: '2026-12-05', z: 13, x: 4272, y: 2913 });
  });

  it('accepts tiles anywhere in the world (Rome, Frankfurt, Yosemite, Lyngen)', () => {
    for (const p of ['/s2/2026-12-05/13/4380/3044.png', '/s2/2026-12-05/13/4293/2774.png', '/s2/2026-12-05/13/1376/3162.png', '/s2/2026-12-05/13/4549/1806.png'])
      expect(typeof parseS2Path(p, TODAY)).toBe('object');
  });

  it('accepts a Sella tile', () => {
    expect(parseS2Path(SELLA.split('?')[0], TODAY)).toEqual({ date: '2026-12-05', z: 13, x: 4364, y: 2897 });
  });
  it.each([
    ['bad date', '/s2/2026-02-30/13/4364/2897.png'],
    ['future', '/s2/2026-12-07/13/4364/2897.png'],
    ['before Sentinel-2', '/s2/2014-01-01/13/4364/2897.png'],
    ['zoom too high', '/s2/2026-12-05/15/8728/5836.png'],
    ['zoom too low', '/s2/2026-12-05/7/68/45.png'],
    ['garbage', '/s2/../../etc'],
  ])('rejects %s', (_, p) => {
    expect(typeof parseS2Path(p, TODAY)).toBe('string');
  });
});

describe('tileBbox3857 / processBody', () => {
  it('computes the world tile and a day-long time range', () => {
    const [minx, miny, maxx, maxy] = tileBbox3857(0, 0, 0);
    expect(minx).toBeCloseTo(-20037508.34, 1);
    expect(maxy).toBeCloseTo(20037508.34, 1);
    expect(maxx - minx).toBeCloseTo(maxy - miny, 6);
    const b = processBody({ date: '2026-12-05', z: 13, x: 4364, y: 2897 }) as {
      input: { data: { dataFilter: { timeRange: { from: string; to: string } } }[] };
    };
    expect(b.input.data[0].dataFilter.timeRange).toEqual({ from: '2026-12-05T00:00:00Z', to: '2026-12-05T23:59:59Z' });
  });
});

describe('handleS2', () => {
  it('fetches a token once, renders the tile, adds CORS and cache headers', async () => {
    const f = fakeFetch();
    const res = await handleS2(req(SELLA), ENV, f, TODAY);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600'); // data recente: non definitiva
    await handleS2(req(SELLA), ENV, f, TODAY);
    expect(f.mock.calls.filter(([u]) => String(u) === TOKEN_URL)).toHaveLength(1);
    const [, init] = f.mock.calls.find(([u]) => String(u) === PROCESS_URL)!;
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });

  it('caches old dates for a long time', async () => {
    const res = await handleS2(req('/s2/2026-11-05/13/4364/2897.png?v=2'), ENV, fakeFetch(), TODAY);
    expect(res.headers.get('Cache-Control')).toContain('immutable');
  });

  it('requires the current render version', async () => {
    const f = fakeFetch();
    expect((await handleS2(req('/s2/2026-12-05/13/4364/2897.png'), ENV, f, TODAY)).status).toBe(400);
    expect((await handleS2(req('/s2/2026-12-05/13/4364/2897.png?v=1'), ENV, f, TODAY)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it('refuses unknown or missing origins without calling upstream', async () => {
    const f = fakeFetch();
    expect((await handleS2(req(SELLA, 'https://evil.example'), ENV, f, TODAY)).status).toBe(403);
    expect((await handleS2(req(SELLA, null), ENV, f, TODAY)).status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });

  it('retries once on a transient 5xx', async () => {
    let n = 0;
    const f = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === TOKEN_URL) return Response.json({ access_token: 'tok', expires_in: 600 });
      return ++n === 1 ? new Response('busy', { status: 503 }) : new Response('PNG', { status: 200 });
    });
    expect((await handleS2(req(SELLA), ENV, f, TODAY)).status).toBe(200);
    expect(n).toBe(2);
  });

  it('reports missing credentials and upstream errors', async () => {
    expect((await handleS2(req(SELLA), { ALLOWED_ORIGINS: ENV.ALLOWED_ORIGINS }, fakeFetch(), TODAY)).status).toBe(503);
    expect((await handleS2(req(SELLA), ENV, fakeFetch(429), TODAY)).status).toBe(429);
    expect((await handleS2(req(SELLA), ENV, fakeFetch(500), TODAY)).status).toBe(502);
  });
});
