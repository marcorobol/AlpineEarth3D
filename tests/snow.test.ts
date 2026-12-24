import { describe, expect, it, vi } from 'vitest';
import { handleSnow, parseSnowPath, snowBody, type SnowTile } from '../worker/snow';
import { resetTokenCache } from '../worker/s2';
import { tileRule } from '../src/sw/policy';
import { buildShareUrl, parseShareHash } from '../src/lib/shareState';

const today = new Date('2026-12-24T12:00:00Z');
const env = { ALLOWED_ORIGINS: 'https://x.test', CDSE_CLIENT_ID: 'i', CDSE_CLIENT_SECRET: 's' };
const get = (path: string, origin = 'https://x.test'): Request => new Request(`https://w.test${path}`, { headers: { Origin: origin } });

describe('neve dal Worker', () => {
  it('percorso: solo Alpi, date recenti, zoom 8–12', () => {
    expect(parseSnowPath('/snow/wet/2026-12-23/10/545/363.png', today)).toMatchObject({ kind: 'wet', z: 10 });
    expect(parseSnowPath('/snow/wet/2025-12-23/10/545/363.png', today)).toBe('data fuori intervallo');
    expect(parseSnowPath('/snow/snow/2026-12-23/13/4360/2900.png', today)).toContain('zoom');
    expect(parseSnowPath('/snow/snow/2026-12-23/10/100/100.png', today)).toBe('fuori dalle Alpi');
  });

  it('richiesta: sette giorni di passaggi, il più recente sopra', () => {
    const body = JSON.stringify(snowBody(parseSnowPath('/snow/snow/2026-12-23/10/545/363.png', today) as SnowTile));
    expect(body).toContain('2026-12-17T00:00:00Z');
    expect(body).toContain('mostRecent');
    expect(body).toContain('FSCOG');
    // Ogni pixel dal passaggio più recente che ha un valore, non solo dall'ultimo.
    expect(body).toContain('ORBIT');
  });

  it('ultima data dal catalogo; origini estranee respinte senza chiamare Copernicus', async () => {
    resetTokenCache();
    const fetchFn = vi.fn(async (u: RequestInfo | URL) =>
      Response.json(String(u).includes('token') ? { access_token: 't' } : { features: [{ properties: { datetime: '2026-12-22T05:00:00Z' } }, { properties: { datetime: '2026-12-23T17:00:00Z' } }] }),
    );
    const res = await handleSnow(get('/snow/latest?c=wet&lon=11.8&lat=46.5'), env, fetchFn, today);
    expect(await res.json()).toEqual({ date: '2026-12-23' });
    fetchFn.mockClear();
    expect((await handleSnow(get('/snow/latest?c=wet&lon=11.8&lat=46.5', 'https://altro.test'), env, fetchFn, today)).status).toBe(403);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('il service worker non conserva la data più recente; il link porta gli strati', () => {
    expect(tileRule(new URL('https://w.workers.dev/snow/latest?c=wet'))).toBeNull();
    expect(tileRule(new URL('https://w.workers.dev/snow/wet/2026-12-23/10/1/1.png?v=1'))).not.toBeNull();
    const flags = { terrainDsm: false, hillshade: false, sun: false, labels: true, trails: true, roads: true, ski: false, alpine: false, contours: false, slope: false, snow: false, wetSnow: true, avalanche: false, aspect: false };
    const url = buildShareUrl('https://x.test/', '#1/2/3', { set: 'recenti', flags, sport: 'hiking', light: 'sun', palette: 'soglie' });
    expect(parseShareHash(url.slice(url.indexOf('#'))).extra?.flags).toEqual(flags);
  });
});
