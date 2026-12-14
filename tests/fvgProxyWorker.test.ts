import { describe, expect, it, vi } from 'vitest';
import { fvgRejectReason, handleFvg } from '../worker/fvgProxy';
import { maskFlatNearWhite } from '../src/lib/nodataMask';

const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
const Q =
  'SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=trueorto_FVG_1720&STYLES=&CRS=EPSG:3857' +
  '&BBOX=1519000,5850000,1520500,5851500&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true';
const url = (q: string, path = '/fvg/wms') => `https://w.example.dev${path}?${q}`;

describe('fvgRejectReason', () => {
  it('accepts the GetMap used by the app', () => expect(fvgRejectReason(new URL(url(Q)))).toBeNull());
  it.each([
    ['path', url(Q, '/fvg/other')],
    ['GetCapabilities', url(Q.replace('GetMap', 'GetCapabilities'))],
    ['layer', url(Q.replace('trueorto_FVG_1720', 'ortofoto2012'))],
    ['CRS', url(Q.replace('EPSG:3857', 'EPSG:4326'))],
    ['size', url(Q.replace('WIDTH=256', 'WIDTH=4096'))],
  ])('rejects %s', (_, u) => expect(fvgRejectReason(new URL(u))).not.toBeNull());
});

describe('handleFvg', () => {
  it('forwards to IRDAT and adds CORS only for allowed origins', async () => {
    const f = vi.fn(async () => new Response('PNG', { status: 200, headers: { 'Content-Type': 'image/png', 'Set-Cookie': 'x=1' } }));
    const res = await handleFvg(new Request(url(Q), { headers: { Origin: 'https://marcorobol.github.io' } }), ENV, f);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(f).toHaveBeenCalledWith(`https://irdat-ortofoto.regione.fvg.it/geoserver/ortofoto/ows?${Q}`, expect.anything());
    const other = await handleFvg(new Request(url(Q), { headers: { Origin: 'https://evil.example' } }), ENV, f);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('rejects bad requests without calling upstream', async () => {
    const f = vi.fn();
    const res = await handleFvg(new Request(url(Q.replace('GetMap', 'GetFeatureInfo'))), ENV, f as unknown as typeof fetch);
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('maskFlatNearWhite black', () => {
  it('clears flat black connected to the edge but keeps textured dark pixels', () => {
    const w = 64;
    const px = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) px[i * 4 + 3] = 255;
    for (let p = 0; p < w * w; p++) if (p % w >= 32) { px[p * 4] = 120 + (p % 7) * 10; px[p * 4 + 1] = 90 + (p % 5) * 10; px[p * 4 + 2] = 60; }
    expect(maskFlatNearWhite(px, w, w, { black: true, minArea: 100 })).toBe(32 * w);
    expect(px[3]).toBe(0);
    expect(px[(40) * 4 + 3]).toBe(255);
  });
});
