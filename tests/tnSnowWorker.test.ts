import { describe, expect, it } from 'vitest';
import { handleTnSnow, lastSnow } from '../worker/tnSnow';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
const req = (query = '?parte=0') => new Request(`https://w.example/tn-snow${query}`, { headers: { Origin: 'https://marcorobol.github.io' } });
const row = (date: string, value: number) => `<snow_depth UM="cm"><date>${date}</date><value>${value}</value></snow_depth>`;
const now = new Date().toISOString().slice(0, 19) + '+00';
const station = (code: string, elevation: number) => `<pointOfMeasureInfo><code>${code}</code><name>${code}</name><elevation>${elevation}</elevation><latitude>46.1</latitude><longitude>11.2</longitude></pointOfMeasureInfo>`;
const upstream = async (url: string) => new Response(url.includes('List') ? station('A', 1500) + station('B', 500) + station('C', 2000) : row('2020-01-01T00:00:00+01', 5) + row(now, 42));

describe('/tn-snow', () => {
  it('legge solo l’ultima misura di neve', () => {
    expect(lastSnow(row('2026-12-30T21:00:00+01', 7) + row('2026-12-30T22:00:00+01', 9))).toEqual({ snow: 9, time: '2026-12-30T21:00:00.000Z' });
    expect(lastSnow('<air_temperature/>')).toBeUndefined();
  });
  it('raccoglie le stazioni alte, metà per parte', async () => {
    const res = await handleTnSnow(req(), ENV, upstream as typeof fetch, null);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    const out = (await res.json()) as { altitude: number; snow: number }[];
    expect(out.map((s) => [s.altitude, s.snow])).toEqual([[1500, 42]]);
    expect(((await (await handleTnSnow(req('?parte=1'), ENV, upstream as typeof fetch, null)).json()) as unknown[]).length).toBe(1);
  });
  it('rifiuta altre richieste e segnala la fonte irraggiungibile', async () => {
    expect((await handleTnSnow(req('?parte=7'), ENV, upstream as typeof fetch, null)).status).toBe(400);
    const down = async () => new Response('', { status: 500 });
    expect((await handleTnSnow(req(), ENV, down as typeof fetch, null)).status).toBe(502);
  });
});
