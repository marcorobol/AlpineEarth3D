import { describe, expect, it } from 'vitest';
import { handleStations } from '../worker/stations';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
const req = (origin = 'https://marcorobol.github.io') => new Request('https://w.example/stations', { headers: { Origin: origin } });
const upstream = async () => new Response('{"features":[{"properties":{"dataURLs":["https://x/s?stazione=T1&token=Segreto2026"]}}]}');

describe('/stations', () => {
  it('adds CORS for the allowed origin and drops access tokens', async () => {
    const res = await handleStations(req(), ENV, upstream as typeof fetch, null);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    const body = await res.text();
    expect(body).toContain('token="');
    expect(body).not.toContain('Segreto2026');
  });
  it('gives no CORS to other origins and reports an upstream failure', async () => {
    expect((await handleStations(req('https://altro.example'), ENV, upstream as typeof fetch, null)).headers.get('Access-Control-Allow-Origin')).toBeNull();
    const down = async () => new Response('', { status: 500 });
    expect((await handleStations(req(), ENV, down as typeof fetch, null)).status).toBe(502);
  });
});
