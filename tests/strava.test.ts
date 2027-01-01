import { describe, expect, it, vi } from 'vitest';
import { decodePolyline } from '../src/strava/polyline';
import { categoryCounts, fmtActivity, fromApi, sportCategory, toFeature, toFeatureCollection, tracksBounds, type StravaActivity } from '../src/strava/activities';
import {
  AUTH_KEY,
  CACHE_KEY,
  CACHE_MAX_AGE_MS,
  CACHE_REFRESH_MS,
  cacheIsStale,
  canReadActivities,
  clearAll,
  loadAuth,
  loadCache,
  saveAuth,
  saveCache,
  type KeyValueStore,
} from '../src/strava/store';
import { authorizeUrl, cleanReturnUrl, MAX_PAGES, parseOAuthReturn, PER_PAGE, STRAVA_API, StravaClient, StravaError } from '../src/strava/api';
import { STRAVA_LAYER_IDS, stravaLayers } from '../src/strava/layers';

/** Esempio ufficiale dell'algoritmo Google: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453). */
const GOOGLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

class MemStore implements KeyValueStore {
  m = new Map<string, string>();
  limit = Infinity;
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.limit) throw new DOMException('pieno', 'QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const act = (id: number, start: string, extra: Partial<StravaActivity> = {}): StravaActivity => ({
  id,
  name: `Giro ${id}`,
  sport: 'Hike',
  start,
  distanceM: 12_345,
  gainM: 876,
  movingS: 3 * 3600 + 5 * 60,
  polyline: GOOGLE,
  ...extra,
});

describe('decodePolyline', () => {
  it('decodes the reference example as [lng, lat]', () => {
    const pts = decodePolyline(GOOGLE);
    expect(pts).toHaveLength(3);
    const want = [
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ];
    pts.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(want[i][0], 5);
      expect(p[1]).toBeCloseTo(want[i][1], 5);
    });
  });

  it('handles empty, truncated and invalid strings without throwing', () => {
    expect(decodePolyline('')).toEqual([]);
    expect(decodePolyline(GOOGLE.slice(0, -2))).toHaveLength(2);
    expect(decodePolyline('  ')).toEqual([]);
  });
});

describe('activities', () => {
  const RAW = {
    id: 987654321,
    name: 'Giro del Sella',
    type: 'Ride',
    sport_type: 'MountainBikeRide',
    start_date: '2026-08-01T06:00:00Z',
    start_date_local: '2026-08-01T08:00:00Z',
    distance: 54_210.3,
    total_elevation_gain: 1820,
    moving_time: 14_000,
    map: { id: 'a987654321', summary_polyline: GOOGLE, resource_state: 2 },
    athlete: { id: 42 },
  };

  it('keeps only the fields shown, from SummaryActivity', () => {
    expect(fromApi(RAW)).toEqual({ id: 987654321, name: 'Giro del Sella', sport: 'MountainBikeRide', start: '2026-08-01T08:00:00Z', distanceM: 54_210.3, gainM: 1820, movingS: 14_000, polyline: GOOGLE });
  });

  it('skips activities without a route and falls back to `type`', () => {
    expect(fromApi({ ...RAW, map: { summary_polyline: '' } })).toBeNull();
    expect(fromApi({ ...RAW, map: { summary_polyline: null } })).toBeNull();
    expect(fromApi(null)).toBeNull();
    expect(fromApi({ ...RAW, sport_type: undefined })?.sport).toBe('Ride');
  });

  it('maps sport types to categories', () => {
    expect(sportCategory('MountainBikeRide')).toBe('mtb');
    expect(sportCategory('EMountainBikeRide')).toBe('mtb');
    expect(sportCategory('GravelRide')).toBe('mtb');
    expect(sportCategory('Ride')).toBe('bici');
    expect(sportCategory('TrailRun')).toBe('corsa');
    expect(sportCategory('BackcountrySki')).toBe('inverno');
    expect(sportCategory('Hike')).toBe('escursione');
    expect(sportCategory('Yoga')).toBe('altro');
  });

  it('converts to a GeoJSON line with popup properties', () => {
    const f = toFeature(fromApi(RAW)!)!;
    expect(f.geometry.type).toBe('LineString');
    expect(f.geometry.coordinates).toHaveLength(3);
    expect(f.id).toBe(987654321);
    expect(f.properties).toMatchObject({ id: 987654321, category: 'mtb', gainM: 1820 });
    expect(toFeature(act(1, '2026-01-01T00:00:00Z', { polyline: '_p~iF~ps|U' }))).toBeNull(); // un solo punto
  });

  it('builds a collection, bounds and legend counts', () => {
    const list = [act(1, '2026-01-01T00:00:00Z'), act(2, '2026-01-02T00:00:00Z', { sport: 'Run' }), act(3, '2026-01-03T00:00:00Z', { sport: 'Walk' })];
    const fc = toFeatureCollection(list);
    expect(fc.features).toHaveLength(3);
    const b = tracksBounds(fc)!;
    expect(b[0]).toBeCloseTo(-126.453, 5);
    expect(b[3]).toBeCloseTo(43.252, 5);
    expect(tracksBounds({ type: 'FeatureCollection', features: [] })).toBeNull();
    expect(categoryCounts(list).map((c) => [c.id, c.count])).toEqual([
      ['escursione', 2],
      ['corsa', 1],
    ]);
  });

  it('formats date, distance, gain and duration in Italian', () => {
    expect(fmtActivity.date('2026-08-01T23:30:00Z')).toBe('1 agosto 2026'); // ora locale dell'attività, non convertita
    expect(fmtActivity.km(54_210)).toBe('54 km');
    expect(fmtActivity.km(8_420)).toBe('8,4 km');
    expect(fmtActivity.gain(1820.4)).toBe('1820 m D+'); // it-IT non separa le migliaia sotto 10.000
    expect(fmtActivity.gain(12_345)).toBe('12.345 m D+');
    expect(fmtActivity.duration(3 * 3600 + 5 * 60)).toBe('3 h 05 min');
    expect(fmtActivity.duration(42 * 60)).toBe('42 min');
  });
});

describe('store', () => {
  const NOW = Date.parse('2026-12-08T12:00:00Z');

  it('saves and loads tokens; checks the granted scope', () => {
    const s = new MemStore();
    expect(loadAuth(s)).toBeNull();
    saveAuth(s, { accessToken: 'a', refreshToken: 'r', expiresAt: 1, scope: 'read,activity:read_all' });
    expect(loadAuth(s)?.refreshToken).toBe('r');
    s.setItem(AUTH_KEY, '{rotto');
    expect(loadAuth(s)).toBeNull();
    expect(canReadActivities('read,activity:read_all')).toBe(true);
    expect(canReadActivities('read activity:read')).toBe(true);
    expect(canReadActivities('read')).toBe(false);
    expect(canReadActivities('')).toBe(false);
  });

  it('keeps the newest activities first and refreshes after 48 hours', () => {
    const s = new MemStore();
    const c = saveCache(s, [act(1, '2026-01-01T00:00:00Z'), act(3, '2026-03-01T00:00:00Z'), act(2, '2026-02-01T00:00:00Z')], { athleteId: 42 }, NOW);
    expect(c.activities.map((a) => a.id)).toEqual([3, 2, 1]);
    expect(loadCache(s, NOW)?.activities).toHaveLength(3);
    expect(cacheIsStale(c, NOW + CACHE_REFRESH_MS - 1)).toBe(false);
    expect(cacheIsStale(c, NOW + CACHE_REFRESH_MS)).toBe(true);
    expect(cacheIsStale({ ...c, partial: true }, NOW)).toBe(true);
  });

  it('deletes the copy after 7 days (Strava API Policy §6.2), even offline', () => {
    const s = new MemStore();
    saveCache(s, [act(1, '2026-01-01T00:00:00Z')], {}, NOW);
    expect(loadCache(s, NOW + CACHE_MAX_AGE_MS - 1)).not.toBeNull();
    expect(loadCache(s, NOW + CACHE_MAX_AGE_MS)).toBeNull();
    expect(s.getItem(CACHE_KEY)).toBeNull();
  });

  it('drops the oldest activities beyond the size cap or the browser quota', () => {
    const list = Array.from({ length: 50 }, (_, i) => act(i + 1, `2026-01-${String((i % 28) + 1).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00:00Z`));
    const one = JSON.stringify(list[0]).length + 1; // id a una cifra: le altre sono un po' più lunghe
    const s = new MemStore();
    const c = saveCache(s, list, {}, NOW, one * 10 + 2);
    expect(c.activities.length).toBeGreaterThanOrEqual(9);
    expect(c.activities.length).toBeLessThanOrEqual(10);
    expect(c.dropped).toBe(50 - c.activities.length);
    expect(c.activities[0].start >= c.activities.at(-1)!.start).toBe(true); // tenute le più recenti
    const tight = new MemStore();
    tight.limit = one * 7;
    const c2 = saveCache(tight, list, {}, NOW);
    expect(c2.activities.length).toBeLessThanOrEqual(6);
    expect(c2.activities.length).toBeGreaterThan(0);
    expect(loadCache(tight, NOW)?.activities).toHaveLength(c2.activities.length);
  });

  it('clears tokens and copy on disconnect', () => {
    const s = new MemStore();
    saveAuth(s, { accessToken: 'a', refreshToken: 'r', expiresAt: 1, scope: '' });
    saveCache(s, [act(1, '2026-01-01T00:00:00Z')], {}, NOW);
    clearAll(s);
    expect(s.m.size).toBe(0);
  });
});

describe('OAuth helpers', () => {
  it('builds the authorize URL with read_all and write activities scope', () => {
    const u = new URL(authorizeUrl('12345', 'https://marcorobol.github.io/AlpineEarth3D/', 'abc'));
    expect(u.origin + u.pathname).toBe('https://www.strava.com/oauth/authorize');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: '12345',
      redirect_uri: 'https://marcorobol.github.io/AlpineEarth3D/',
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'activity:read_all,activity:write',
      state: 'abc',
    });
  });

  it('parses the return from Strava and checks the state', () => {
    expect(parseOAuthReturn('', 'abc')).toBeNull();
    expect(parseOAuthReturn('?foo=1', 'abc')).toBeNull();
    expect(parseOAuthReturn('?state=abc&code=xyz&scope=read,activity:read_all', 'abc')).toEqual({ code: 'xyz', scope: 'read,activity:read_all' });
    expect(parseOAuthReturn('?state=abc&error=access_denied', 'abc')).toEqual({ error: 'autorizzazione negata' });
    expect(parseOAuthReturn('?state=other&code=xyz', 'abc')).toHaveProperty('error');
    expect(parseOAuthReturn('?state=abc&code=xyz', null)).toHaveProperty('error');
  });

  it('cleans the URL and restores the view', () => {
    expect(cleanReturnUrl('https://x.io/AlpineEarth3D/?state=a&code=b&scope=c&keep=1', '#14/46.5/11.8')).toBe('https://x.io/AlpineEarth3D/?keep=1#14/46.5/11.8');
  });
});

describe('StravaClient', () => {
  const WORKER = 'https://w.dev';
  const NOW = Date.parse('2026-12-08T12:00:00Z');
  const page = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => ({ id: from + i + 1, name: 'x', sport_type: 'Run', start_date_local: '2026-01-01T00:00:00Z', map: { summary_polyline: i % 10 === 9 ? '' : GOOGLE } }));

  function setup(apiStatuses: number[] = [], pages: unknown[][] = []) {
    const store = new MemStore();
    saveAuth(store, { accessToken: 'old', refreshToken: 'ref1', expiresAt: NOW / 1000 + 3600, scope: 'activity:read_all', athleteId: 42, firstname: 'Marco' });
    let call = 0;
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u === `${WORKER}/strava/config`) return Response.json({ configured: true, clientId: '12345' });
      if (u === `${WORKER}/strava/refresh`) return Response.json({ access_token: 'new', refresh_token: 'ref2', expires_at: NOW / 1000 + 21600 });
      if (u === `${WORKER}/strava/revoke`) return new Response(null, { status: 204 });
      if (u.startsWith(`${STRAVA_API}/athlete/activities`)) {
        const status = apiStatuses[call] ?? 200;
        const body = pages[call] ?? [];
        call++;
        void init;
        return status === 200 ? Response.json(body) : new Response('{}', { status });
      }
      throw new Error(`inatteso ${u}`);
    });
    return { store, f, client: new StravaClient({ workerUrl: WORKER, store, fetch: f as typeof fetch, now: () => NOW }) };
  }

  it('carica un GPX, aspetta l’esito e riconosce i doppioni', async () => {
    const store = new MemStore();
    saveAuth(store, { accessToken: 'a', refreshToken: 'r', expiresAt: NOW / 1000 + 3600, scope: 'activity:write', athleteId: 1, firstname: 'M' });
    const answers = [
      { status: 201, body: { id_str: '9', activity_id: null } },
      { status: 200, body: { id_str: '9', activity_id: 77 } },
      { status: 201, body: { error: 'x.gpx duplicate of activity 5' } },
    ];
    const urls: string[] = [];
    const f = vi.fn(async (url: string | URL | Request) => {
      urls.push(String(url).replace(STRAVA_API, ''));
      const a = answers.shift()!;
      return Response.json(a.body, { status: a.status });
    });
    const client = new StravaClient({ store, fetch: f as typeof fetch, now: () => NOW });
    const file = new Blob(['<gpx/>']);
    expect(await client.upload(file, 'Uscita', 'u1', async () => undefined)).toBe('caricata');
    expect(await client.upload(file, 'Uscita', 'u1', async () => undefined)).toBe('doppione');
    expect(urls).toEqual(['/uploads', '/uploads/9', '/uploads']);
  });

  it('reads the config; without Worker says not configured', async () => {
    expect(await setup().client.config()).toEqual({ configured: true, clientId: '12345' });
    expect(await new StravaClient({ store: new MemStore() }).config()).toMatchObject({ configured: false });
    const f404 = vi.fn(async () => new Response('percorso non ammesso', { status: 400 }));
    expect(await new StravaClient({ workerUrl: WORKER, store: new MemStore(), fetch: f404 as typeof fetch }).config()).toMatchObject({ configured: false });
  });

  it('pages through activities (200 per page) and skips those without a route', async () => {
    const { client, f } = setup([200, 200], [page(PER_PAGE), page(50, PER_PAGE)]);
    const progress: number[] = [];
    const r = await client.fetchActivities((n) => progress.push(n));
    expect(r.partial).toBe(false);
    expect(r.activities).toHaveLength(225);
    expect(r.skipped).toBe(25);
    expect(progress).toEqual([200, 250]);
    const urls = f.mock.calls.map(([u]) => String(u));
    expect(urls).toEqual([`${STRAVA_API}/athlete/activities?per_page=200&page=1`, `${STRAVA_API}/athlete/activities?per_page=200&page=2`]);
    expect((f.mock.calls[0][1] as RequestInit).headers).toEqual({ Authorization: 'Bearer old' });
  });

  it('stops at MAX_PAGES and marks the list partial', async () => {
    const { client } = setup([], Array.from({ length: MAX_PAGES + 5 }, (_, i) => page(PER_PAGE, i * PER_PAGE)));
    const r = await client.fetchActivities();
    expect(r.partial).toBe(true);
    expect(r.activities.length).toBe(MAX_PAGES * PER_PAGE * 0.9);
  });

  it('stops at the rate limit keeping what was read', async () => {
    const { client } = setup([200, 429], [page(PER_PAGE)]);
    const r = await client.fetchActivities();
    expect(r.partial).toBe(true);
    expect(r.activities).toHaveLength(180);
    const { client: c2 } = setup([429]);
    await expect(c2.fetchActivities()).rejects.toMatchObject({ kind: 'rate' });
  });

  it('refreshes the token once on 401 and stores the new refresh token', async () => {
    const { client, f, store } = setup([401, 200], [[], page(3)]);
    const r = await client.fetchActivities();
    expect(r.activities).toHaveLength(3);
    expect(f.mock.calls.filter(([u]) => String(u).endsWith('/strava/refresh'))).toHaveLength(1);
    expect(JSON.parse(String(f.mock.calls.find(([u]) => String(u).endsWith('/strava/refresh'))![1]!.body))).toEqual({ refresh_token: 'ref1' });
    expect(loadAuth(store)).toMatchObject({ accessToken: 'new', refreshToken: 'ref2', athleteId: 42, firstname: 'Marco', scope: 'activity:read_all' });
  });

  it('refreshes ahead of expiry', async () => {
    const { client, store, f } = setup();
    saveAuth(store, { ...loadAuth(store)!, expiresAt: NOW / 1000 + 60 });
    expect(await client.accessToken()).toBe('new');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('reports a revoked authorization as an auth error', async () => {
    const { client } = setup([401, 403]);
    await expect(client.fetchActivities()).rejects.toBeInstanceOf(StravaError);
  });

  it('disconnect revokes via the Worker and clears the browser copy', async () => {
    const { client, store, f } = setup();
    saveCache(store, [act(1, '2026-01-01T00:00:00Z')], {}, NOW);
    expect(await client.disconnect()).toBe(true);
    expect(store.m.size).toBe(0);
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ token: 'ref1' });
  });

  it('beginLogin stores state and view for the return', () => {
    const { client } = setup();
    const session = new MemStore();
    const u = new URL(client.beginLogin('12345', 'http://127.0.0.1:5182/', session, '#12/46.5/11.8'));
    const saved = StravaClient.takeLoginState(session)!;
    expect(u.searchParams.get('state')).toBe(saved.state);
    expect(saved.state).toMatch(/^[0-9a-f]{32}$/);
    expect(saved.hash).toBe('#12/46.5/11.8');
    expect(StravaClient.takeLoginState(session)).toBeNull();
  });
});

describe('layers', () => {
  it('has tracks, heat and a hit layer, toggled independently', () => {
    const ls = stravaLayers({ tracks: true, heat: false });
    expect(ls.map((l) => l.id)).toEqual([...STRAVA_LAYER_IDS]);
    const vis = Object.fromEntries(ls.map((l) => [l.id, (l.layout as { visibility: string }).visibility]));
    expect(vis).toEqual({ 'strava-heat-glow': 'none', 'strava-heat-core': 'none', 'strava-casing': 'visible', 'strava-tracks': 'visible', 'strava-hit': 'visible' });
    expect(ls.every((l) => l.type === 'line')).toBe(true); // drappeggiati sul terreno (heatmap no)
  });
});
