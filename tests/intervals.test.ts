import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { importFiles, originalReader, type ImportedActivity } from '../src/activities/importer';
import { fileStartMs, fromList, planUpload, StartIndex, trackFromMap, type IntervalsActivity } from '../src/intervals/activities';
import { AUTH_KEY, canRead, canUpload, INTERVALS_API, INTERVALS_TOKEN, IntervalsClient, isIntervalsReturn, pkceChallenge, redirectUri, scopeFor } from '../src/intervals/api';
import { parseOAuthReturn } from '../src/strava/api';
import { decodePolyline } from '../src/strava/polyline';
import { csvRow, makeGpx, makeZip, pordoiTrack, STRAVA_CSV_HEADER } from './fixtures/activityFiles';

const T0 = Date.parse('2026-07-12T06:30:00Z');
const enc = (s: string) => new TextEncoder().encode(s);
const kv = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
type Call = { url: string; init?: RequestInit };
function client(reply: (c: Call) => Response, scope = 'ACTIVITY:WRITE') {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const store = kv();
  const session = kv();
  if (scope) store.setItem(AUTH_KEY, JSON.stringify({ accessToken: 'tok', scope, athleteId: 'i1' }));
  const c = new IntervalsClient({
    store,
    session,
    now: () => 0,
    sleep: async (ms) => void sleeps.push(ms),
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return reply({ url, init });
    }) as typeof fetch,
  });
  return { c, calls, sleeps, store, session };
}

describe('login', () => {
  it('computes the S256 challenge of RFC 7636, appendix B', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('asks for a code, then trades it with the verifier and no secret', async () => {
    const { c, calls, store } = client(() => Response.json({ access_token: 'nuovo', scope: 'ACTIVITY:WRITE', athlete: { id: 'i9', name: 'Marco' } }), '');
    const url = new URL(await c.beginLogin('https://x.test/app/', '#12/46/11', true));
    const q = url.searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ client_id: '3100', redirect_uri: 'https://x.test/app/', scope: 'ACTIVITY:WRITE', code_challenge_method: 'S256' });
    const back = `?code=abc&state=${q.get('state')}`;
    expect(isIntervalsReturn(back)).toBe(true);
    const r = c.finishLogin(back);
    expect(r.hash).toBe('#12/46/11');
    expect(await r.auth).toEqual({ accessToken: 'nuovo', scope: 'ACTIVITY:WRITE', athleteId: 'i9', name: 'Marco' });
    expect(calls[0].url).toBe(INTERVALS_TOKEN);
    const body = calls[0].init!.body as URLSearchParams;
    expect([...body.keys()].sort()).toEqual(['client_id', 'code', 'code_verifier', 'redirect_uri']);
    expect(await pkceChallenge(body.get('code_verifier')!)).toBe(q.get('code_challenge'));
    expect(store.getItem(AUTH_KEY)).toContain('nuovo');
    // Lo stato vale una volta sola.
    await expect(c.finishLogin(back).auth).rejects.toThrow('non richiesta');
  });

  it('refuses a foreign state and a denied authorization', async () => {
    const { c, calls } = client(() => Response.json({}), '');
    await c.beginLogin('https://x.test/', '', false);
    await expect(c.finishLogin('?code=abc&state=icu-altro').auth).rejects.toThrow('non richiesta');
    const state = new URL(await c.beginLogin('https://x.test/', '', false)).searchParams.get('state');
    await expect(c.finishLogin(`?error=access_denied&state=${state}`).auth).rejects.toThrow('negata');
    expect(calls).toHaveLength(0);
  });

  it('does not take a Strava return for its own', () => {
    const strava = '?code=abc&scope=activity:read_all&state=0123abcd';
    expect(isIntervalsReturn(strava)).toBe(false);
    expect(parseOAuthReturn(strava, '0123abcd')).toMatchObject({ code: 'abc' });
  });

  it('scopes and redirect address', () => {
    expect([canRead(scopeFor(false)), canUpload(scopeFor(false)), canRead(scopeFor(true)), canUpload(scopeFor(true))]).toEqual([true, false, true, true]);
    expect(canUpload('ACTIVITY:READ,WELLNESS:WRITE')).toBe(false);
    expect(redirectUri({ origin: 'https://x.test', pathname: '/app/index.html' })).toBe('https://x.test/app/');
  });
});

describe('API calls', () => {
  it('lists with the token, spacing the requests', async () => {
    const { c, calls, sleeps } = client(() => Response.json([{ id: 'i5', type: 'Hike', start_date: '2026-07-12T06:30:00Z', stream_types: ['latlng'] }, null]));
    expect((await c.list()).map((l) => l.activity.id)).toEqual(['i5']);
    await c.list();
    expect(calls[0].url).toContain(`${INTERVALS_API}/athlete/0/activities?oldest=1970-01-01&fields=id,`);
    expect(calls[0].init!.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(sleeps).toEqual([140]);
  });

  it('uploads the original file with name and external id', async () => {
    const { c, calls } = client(() => new Response('{}', { status: 201 }));
    expect(await c.upload(new Blob(['x']), '501.fit.gz', { name: 'Pordoi & Sella', externalId: 'strava-111' })).toBe(true);
    const u = new URL(calls[0].url);
    expect(Object.fromEntries(u.searchParams)).toEqual({ name: 'Pordoi & Sella', external_id: 'strava-111' });
    expect(((calls[0].init!.body as FormData).get('file') as File).name).toBe('501.fit.gz');
    expect(await client(() => new Response('{}', { status: 200 })).c.upload(new Blob(['x']), 'a.gpx', {})).toBe(false);
  });

  it('tells refused files, limits and lost permission apart', async () => {
    const kind = (status: number) => client(() => new Response('', { status })).c.upload(new Blob(['x']), 'a.gpx', {}).catch((e: { kind: string }) => e.kind);
    expect([await kind(400), await kind(429), await kind(401), await kind(500)]).toEqual(['file', 'rate', 'auth', 'network']);
  });

  it('retries once after a 429', async () => {
    let n = 0;
    const { c } = client(() => (n++ ? Response.json([]) : new Response('', { status: 429 })));
    expect(await c.list()).toEqual([]);
  });

  it('forgets the token on disconnect even without network', async () => {
    const { c, store } = client(() => {
      throw new TypeError('rete');
    });
    expect(await c.disconnect()).toBe(false);
    expect(store.getItem(AUTH_KEY)).toBeNull();
  });
});

describe('activities', () => {
  it('reads a list row, keeping device and origin', () => {
    const l = fromList({ id: 'i5', name: 'Sella', type: 'BackcountrySki', start_date: '2026-07-12T06:30:00Z', start_date_local: '2026-07-12T08:30:00', distance: 1200.5, total_elevation_gain: 90, moving_time: 600, source: 'GARMIN_CONNECT', device_name: 'Garmin Fenix 7', stream_types: ['time', 'latlng'] })!;
    expect(l.hasTrack).toBe(true);
    expect(l.activity).toMatchObject({ id: 'i5', sport: 'BackcountrySki', start: '2026-07-12T08:30:00Z', startMs: T0, device: 'Garmin Fenix 7', origin: 'GARMIN_CONNECT' });
    expect(fromList({ id: 'i6', stream_types: ['heartrate'] })!.hasTrack).toBe(false);
    expect(fromList({ id: 'i8', distance: 5000 })!.hasTrack).toBe(true);
    expect(fromList({ id: '7', source: 'STRAVA', stream_types: ['latlng'] })!.hasTrack).toBe(false);
  });

  it('turns latlngs into a simplified polyline, skipping gaps', () => {
    const t = trackFromMap({ latlngs: [[46.5, 11.8], null, [46.51, 11.81], [0, 0], [46.52, 11.8]] });
    expect(t.points).toBe(3);
    expect(decodePolyline(t.polyline)[0]).toEqual([11.8, 46.5]);
    expect(trackFromMap({ latlngs: null })).toEqual({ polyline: '', points: 0 });
  });

  it('matches by start time within two minutes', () => {
    const ix = new StartIndex([{ ms: T0, value: 'a' }, { ms: undefined, value: 'b' }, { ms: T0 + 3_600_000, value: 'c' }]);
    expect([ix.find(T0 + 90_000), ix.find(T0 - 119_000), ix.find(T0 + 121_000), ix.find(T0 + 3_600_000), ix.find(undefined)]).toEqual(['a', 'a', undefined, 'c', undefined]);
    expect(fileStartMs({ id: `t${T0 / 1000}` } as ImportedActivity)).toBe(T0);
    expect(fileStartMs({ id: 'fsenza.gpx' })).toBeUndefined();
  });
});

describe('uploading an archive', () => {
  it('collects every datable file, skips those already there and reads back the originals', async () => {
    const day = 86_400_000;
    const gz = new Uint8Array(gzipSync(enc(makeGpx(pordoiTrack(T0 + day, 30)))));
    const csv = [STRAVA_CSV_HEADER, csvRow({ id: 222, date: 'Jul 13, 2026, 6:30:00 AM', name: 'Sass Pordoi', type: 'Hike', file: 'activities/502.gpx.gz', km: 1, movingS: 300, gainM: 80 })].join('\n');
    const zip = Object.assign(new Blob([makeZip([{ name: 'export/activities.csv', data: enc(csv) }, { name: 'export/activities/501.gpx', data: enc(makeGpx(pordoiTrack(T0, 30))) }, { name: 'export/activities/502.gpx.gz', data: gz }])]), { name: 'export.zip' });
    const loose = Object.assign(new Blob([makeGpx(pordoiTrack(T0 + 2 * day, 30), { name: 'Garmin' })]), { name: 'garmin.gpx' });
    const again = Object.assign(new Blob([makeGpx(pordoiTrack(T0 + 2 * day, 20))]), { name: 'copia.gpx' });
    const files = [zip, loose, again];
    const { uploads } = await importFiles(files);
    expect(uploads).toHaveLength(4);

    const remote = [{ id: 'i1', startMs: T0 + 20_000, start: '' }] as IntervalsActivity[];
    const plan = planUpload(uploads, remote);
    expect(plan.present).toBe(2);
    expect(plan.upload.map((c) => c.startMs)).toEqual([T0 + 2 * day, T0 + day]);
    expect(plan.upload[1]).toMatchObject({ file: 0, entry: 'export/activities/502.gpx.gz', name: 'Sass Pordoi', stravaId: 222 });

    const read = originalReader(files);
    const f = await read(plan.upload[1]);
    expect(f.name).toBe('502.gpx.gz');
    expect(new Uint8Array(await f.data.arrayBuffer())).toEqual(gz);
    expect((await read(plan.upload[0])).data).toBe(files[plan.upload[0].file]);
  });

  it('knows Strava stubs by local time', () => {
    const local = new Date(T0 - new Date(T0).getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
    const stub = fromList({ id: '9', source: 'STRAVA', start_date_local: local })!.activity;
    expect(planUpload([{ file: 0, startMs: T0 }], [stub])).toEqual({ upload: [], present: 1 });
  });
});
