import { describe, expect, it } from 'vitest';
import { handleC2c, MAX_TRACKS, toLonLat, trackLines, type OutingTrack } from '../worker/c2c';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
const ORIGIN = 'https://marcorobol.github.io';
const req = (path: string, origin = ORIGIN) => new Request(`https://w.example${path}`, { headers: { Origin: origin } });
const geom = JSON.stringify({ type: 'MultiLineString', coordinates: [[[1167866.1, 5845652.7, 2003.4, 1795852242], [1167900, 5845700, 2010, 1795852300]]] });

function fakeApi(nOutings = 5) {
  const calls: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    expect(new Headers(init?.headers).get('User-Agent')).toContain('alpine-earth-3d');
    if (url.includes('/outings?r=')) {
      const documents = Array.from({ length: nOutings }, (_, i) => ({ document_id: 100 + i, geometry: { has_geom_detail: i !== 1 } }));
      return Response.json({ total: nOutings, documents });
    }
    const id = Number(/\/outings\/(\d+)/.exec(url)?.[1]);
    return Response.json({
      document_id: id,
      date_start: '2026-02-01',
      author: { name: 'autore' },
      locales: [{ title: 'Gita' }],
      license: { id: 'CC-BY-NC-ND-3.0', attribution_url: `https://www.camptocamp.org/outings/history/${id}/fr` },
      geometry: { has_geom_detail: true, geom_detail: geom },
    });
  }) as typeof fetch;
  return { fetchFn, calls };
}

class MemCache {
  store = new Map<string, Response>();
  async match(r: Request) {
    return this.store.get(r.url)?.clone();
  }
  async put(r: Request, res: Response) {
    this.store.set(r.url, res.clone());
  }
}

describe('Camptocamp outings proxy', () => {
  it('converts EPSG:3857 tracks to lon/lat and drops height and time', () => {
    const [lon, lat] = toLonLat(1167866.1, 5845652.7);
    expect(lon).toBeCloseTo(10.4911, 3);
    expect(lat).toBeCloseTo(46.406, 3);
    expect(trackLines(geom)[0][0]).toEqual([lon, lat]);
    expect(trackLines(JSON.stringify({ type: 'Point', coordinates: [0, 0] }))).toEqual([]);
  });

  it('returns at most MAX_TRACKS tracked outings with licence and author, then serves from cache', async () => {
    const api = fakeApi();
    const cache = new MemCache() as unknown as Cache;
    const res = await handleC2c(req('/c2c/routes/53026/outings'), ENV, api.fetchFn, cache);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const body = (await res.json()) as { withTrack: number; outings: OutingTrack[] };
    expect(body.withTrack).toBe(4);
    expect(body.outings.map((o) => o.id)).toEqual([100, 102, 103]);
    expect(body.outings).toHaveLength(MAX_TRACKS);
    expect(body.outings[0]).toMatchObject({ author: 'autore', license: 'CC-BY-NC-ND-3.0', url: 'https://www.camptocamp.org/outings/100/it' });
    expect(api.calls).toHaveLength(1 + MAX_TRACKS);
    const again = await handleC2c(req('/c2c/routes/53026/outings'), ENV, api.fetchFn, cache);
    expect(again.status).toBe(200);
    expect(api.calls).toHaveLength(1 + MAX_TRACKS);
  });

  it('rejects other origins, bad paths and upstream errors', async () => {
    const api = fakeApi();
    expect((await handleC2c(req('/c2c/routes/1/outings', 'https://evil.example'), ENV, api.fetchFn, null)).status).toBe(403);
    expect((await handleC2c(req('/c2c/routes/abc/outings'), ENV, api.fetchFn, null)).status).toBe(404);
    expect((await handleC2c(req('/c2c/routes/1/../x'), ENV, api.fetchFn, null)).status).toBe(404);
    expect(api.calls).toHaveLength(0);
    const down = (async () => new Response('no', { status: 503 })) as typeof fetch;
    expect((await handleC2c(req('/c2c/routes/1/outings'), ENV, down, null)).status).toBe(502);
  });
});
