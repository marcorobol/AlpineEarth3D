import { describe, expect, it, vi } from 'vitest';
import { handleStrava, pickToken, STRAVA_REVOKE_URL, STRAVA_TOKEN_URL } from '../worker/strava';
import worker from '../worker/index';

const ORIGIN = 'https://marcorobol.github.io';
const ENV = { ALLOWED_ORIGINS: ORIGIN, STRAVA_CLIENT_ID: '12345', STRAVA_CLIENT_SECRET: 'segreto-di-prova' };
const CODE = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
const req = (path: string, init: RequestInit = {}, origin: string | null = ORIGIN) =>
  new Request(`https://w.dev${path}`, { ...init, headers: { ...(origin ? { Origin: origin } : {}), ...(init.headers as Record<string, string>) } });
const post = (path: string, body: unknown, origin: string | null = ORIGIN) =>
  req(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }, origin);

const TOKEN = { token_type: 'Bearer', access_token: 'acc', refresh_token: 'ref', expires_at: 1_800_000_000, expires_in: 21600, athlete: { id: 42, firstname: 'Marco', city: 'Trento' } };

function fakeFetch(status = 200) {
  return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    void _init;
    if (String(url) === STRAVA_TOKEN_URL) return status === 200 ? Response.json(TOKEN) : new Response('{"message":"Bad Request"}', { status });
    if (String(url) === STRAVA_REVOKE_URL) return new Response(null, { status });
    throw new Error(`inatteso ${url}`);
  });
}

describe('handleStrava', () => {
  it('reports configuration with the public client id only', async () => {
    const res = await handleStrava(req('/strava/config'), ENV, fakeFetch());
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ configured: true, clientId: '12345' });
    expect(body).not.toContain('segreto');
  });

  it('says not configured without secrets, and refuses token calls with 503', async () => {
    const env = { ALLOWED_ORIGINS: ORIGIN };
    expect(await (await handleStrava(req('/strava/config'), env)).json()).toEqual({ configured: false });
    const f = fakeFetch();
    expect((await handleStrava(post('/strava/token', { code: CODE }), env, f)).status).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });

  it('exchanges the code with the client secret and returns only the needed fields', async () => {
    const f = fakeFetch();
    const res = await handleStrava(post('/strava/token', { code: CODE }), ENV, f);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ access_token: 'acc', refresh_token: 'ref', expires_at: 1_800_000_000, athlete: { id: 42, firstname: 'Marco' } });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe(STRAVA_TOKEN_URL);
    const sent = new URLSearchParams(String((init as RequestInit).body));
    expect(Object.fromEntries(sent)).toEqual({ client_id: '12345', client_secret: 'segreto-di-prova', grant_type: 'authorization_code', code: CODE });
  });

  it('refreshes with grant_type=refresh_token', async () => {
    const f = fakeFetch();
    const res = await handleStrava(post('/strava/refresh', { refresh_token: 'refresh0123456789' }), ENV, f);
    expect(res.status).toBe(200);
    const sent = new URLSearchParams(String((f.mock.calls[0][1] as RequestInit).body));
    expect(sent.get('grant_type')).toBe('refresh_token');
    expect(sent.get('refresh_token')).toBe('refresh0123456789');
  });

  it('revokes with HTTP Basic auth', async () => {
    const f = fakeFetch();
    const res = await handleStrava(post('/strava/revoke', { token: 'refresh0123456789' }), ENV, f);
    expect(res.status).toBe(204);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe(STRAVA_REVOKE_URL);
    expect((init as RequestInit).headers).toMatchObject({ Authorization: `Basic ${btoa('12345:segreto-di-prova')}` });
    expect(String((init as RequestInit).body)).toBe('token=refresh0123456789');
  });

  it('maps Strava errors: rejected code → 401, rate limit → 429, outage → 502', async () => {
    expect((await handleStrava(post('/strava/token', { code: CODE }), ENV, fakeFetch(400))).status).toBe(401);
    expect((await handleStrava(post('/strava/token', { code: CODE }), ENV, fakeFetch(429))).status).toBe(429);
    expect((await handleStrava(post('/strava/token', { code: CODE }), ENV, fakeFetch(503))).status).toBe(502);
  });

  it.each([
    ['missing code', {}],
    ['odd characters', { code: 'abc&client_secret=x' }],
    ['too short', { code: 'abc' }],
    ['not a string', { code: 123456789 }],
  ])('rejects bad input (%s)', async (_, body) => {
    const f = fakeFetch();
    expect((await handleStrava(post('/strava/token', body), ENV, f)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it('rejects unknown origins, missing Origin, wrong methods and paths', async () => {
    const f = fakeFetch();
    expect((await handleStrava(post('/strava/token', { code: CODE }, 'https://evil.example'), ENV, f)).status).toBe(403);
    expect((await handleStrava(post('/strava/token', { code: CODE }, null), ENV, f)).status).toBe(403);
    expect((await handleStrava(req('/strava/token'), ENV, f)).status).toBe(405);
    expect((await handleStrava(post('/strava/config', {}), ENV, f)).status).toBe(405);
    expect((await handleStrava(post('/strava/athlete', {}), ENV, f)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it('answers the CORS preflight for POST with JSON', async () => {
    const res = await handleStrava(req('/strava/token', { method: 'OPTIONS' }), ENV);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  });

  it('is routed by the Worker entry point', async () => {
    const res = await worker.fetch(req('/strava/config'), ENV as never);
    expect(await res.json()).toEqual({ configured: true, clientId: '12345' });
  });
});

describe('pickToken', () => {
  it('rejects incomplete replies', () => {
    expect(pickToken({ access_token: 'a' })).toBeNull();
    expect(pickToken({ access_token: 'a', refresh_token: 'r', expires_at: 1 })).toEqual({ access_token: 'a', refresh_token: 'r', expires_at: 1 });
  });
});
