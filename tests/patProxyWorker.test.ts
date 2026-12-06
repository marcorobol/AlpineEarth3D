import { describe, expect, it, vi } from 'vitest';
import { handle, rejectReason } from '../worker/patProxy';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io, http://localhost:5173' };
const OK_QUERY =
  'SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ecw-rgb-2015&STYLES=&CRS=EPSG:3857' +
  '&BBOX=1252344,5850000,1262344,5860000&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true';
const url = (q: string, path = '/ecw-rgb-2015/wms') => `https://w.example.dev${path}?${q}`;

function fakeFetch() {
  return vi.fn(async () => new Response('PNG', { status: 200, headers: { 'Content-Type': 'image/png', 'Set-Cookie': 'x=1' } }));
}

describe('rejectReason', () => {
  it('accepts the GetMap used by the app', () => {
    expect(rejectReason(new URL(url(OK_QUERY)))).toBeNull();
  });
  it.each([
    ['other path', url(OK_QUERY, '/other/wms')],
    ['GetCapabilities', url(OK_QUERY.replace('GetMap', 'GetCapabilities'))],
    ['other layer', url(OK_QUERY.replace('LAYERS=ecw-rgb-2015', 'LAYERS=foo'))],
    ['other CRS', url(OK_QUERY.replace('EPSG:3857', 'EPSG:4326'))],
    ['huge tile', url(OK_QUERY.replace('WIDTH=256', 'WIDTH=4096'))],
  ])('rejects %s', (_, u) => {
    expect(rejectReason(new URL(u))).not.toBeNull();
  });
});

describe('handle', () => {
  it('forwards to the PAT upstream and adds CORS for allowed origins', async () => {
    const f = fakeFetch();
    const res = await handle(new Request(url(OK_QUERY), { headers: { Origin: 'https://marcorobol.github.io' } }), ENV, f);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(f).toHaveBeenCalledWith(`https://siat.provincia.tn.it/geoserver/stem/ecw-rgb-2015/wms?${OK_QUERY}`, expect.anything());
  });

  it('gives no CORS header to unknown origins', async () => {
    const res = await handle(new Request(url(OK_QUERY), { headers: { Origin: 'https://evil.example' } }), ENV, fakeFetch());
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('rejects non-GetMap requests without calling upstream', async () => {
    const f = fakeFetch();
    const res = await handle(new Request(url('REQUEST=GetCapabilities&SERVICE=WMS')), ENV, f);
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
    expect((await handle(new Request(url(OK_QUERY), { method: 'POST' }), ENV, f)).status).toBe(405);
  });

  it('answers CORS preflight', async () => {
    const res = await handle(new Request(url(OK_QUERY), { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }), ENV);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });
});
