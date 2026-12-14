import { describe, expect, it } from 'vitest';
import { DEM_ARCHIVES, handleDem, parseRange, resolveRange, type R2Like } from '../worker/dem';

const DATA = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
/** Bucket R2 finto in memoria con un solo archivio. */
function bucket(): R2Like {
  return {
    async head(key) {
      return key === 'tn-dsm-c16-01.pmtiles' ? { size: DATA.length, httpEtag: '"e1"' } : null;
    },
    async get(key, options) {
      if (key !== 'tn-dsm-c16-01.pmtiles') return null;
      const r = options?.range as { offset: number; length: number } | undefined;
      const part = r ? DATA.slice(r.offset, r.offset + r.length) : DATA;
      return { body: new Response(part).body, size: DATA.length, httpEtag: '"e1"' };
    },
  };
}
const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
const ORIGIN = { Origin: 'https://marcorobol.github.io' };
const req = (path: string, headers: Record<string, string> = ORIGIN) => new Request(`https://w.dev${path}`, { headers });

describe('parseRange / resolveRange', () => {
  it('parses single byte ranges', () => {
    expect(parseRange('bytes=0-16383')).toEqual({ offset: 0, length: 16384 });
    expect(parseRange('bytes=500-')).toEqual({ offset: 500 });
    expect(parseRange('bytes=-100')).toEqual({ suffix: 100 });
    expect(parseRange(null)).toBeNull();
    for (const bad of ['bytes=5-1', 'bytes=-', 'bytes=0-1,5-9', 'items=0-1']) expect(parseRange(bad)).toBe('invalid');
  });
  it('clamps to the file size', () => {
    expect(resolveRange({ offset: 0, length: 16384 }, 1000)).toEqual([0, 999]);
    expect(resolveRange({ suffix: 100 }, 1000)).toEqual([900, 999]);
    expect(resolveRange({ offset: 1000 }, 1000)).toBeNull();
  });
});

describe('handleDem', () => {
  it('serves a byte range with 206, CORS and ETag', async () => {
    const env = { ...ENV, DEM_BUCKET: bucket() };
    const res = await handleDem(req('/dem/tn-dsm-c16-01.pmtiles', { ...ORIGIN, Range: 'bytes=10-19' }), env);
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 10-19/1000');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    expect(res.headers.get('Access-Control-Expose-Headers')).toContain('ETag');
    expect(res.headers.get('ETag')).toBe('"e1"');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...DATA.slice(10, 20)]);
  });

  it('rejects other origins, unknown archives, bad ranges and missing bucket', async () => {
    const env = { ...ENV, DEM_BUCKET: bucket() };
    expect((await handleDem(req('/dem/tn-dsm-c16-01.pmtiles', { Origin: 'https://evil.example' }), env)).status).toBe(403);
    expect((await handleDem(req('/dem/tn-dsm-c16-01.pmtiles', {}), env)).status).toBe(403);
    expect((await handleDem(req('/dem/altro.pmtiles'), env)).status).toBe(404);
    expect((await handleDem(req('/dem/tn-dsm-05.pmtiles'), env)).status).toBe(404); // archivio di prova non più pubblicato
    expect((await handleDem(req('/dem/x/../tn-dsm-c16-01.pmtiles.bak'), env)).status).toBe(404);
    expect((await handleDem(req('/dem/tn-dsm-c16-01.pmtiles', { ...ORIGIN, Range: 'bytes=2000-' }), env)).status).toBe(416);
    expect((await handleDem(req('/dem/tn-dtm-c16-07.pmtiles'), env)).status).toBe(404); // ammesso ma non caricato
    expect((await handleDem(req('/dem/tn-dsm-c16-01.pmtiles'), ENV)).status).toBe(503);
  });

  it('serves the regional DSM and DTM archives, not the removed zones', () => {
    for (const id of ['tn-dsm-c16-01', 'tn-dtm-c16-01', 'tn-dtm-c16-07']) expect(DEM_ARCHIVES).toContain(id);
    // Zone tolte il 2026-12-08: il Worker non le serve più.
    for (const id of ['tn-dsm-sella-1', 'tn-dtm-sella-2', 'tn-dsm-pale', 'tn-dtm-pale', 'tn-dsm-z16-01']) expect(DEM_ARCHIVES).not.toContain(id);
  });

  it('answers the CORS preflight for Range', async () => {
    const res = await handleDem(new Request('https://w.dev/dem/tn-dsm-c16-01.pmtiles', { method: 'OPTIONS', headers: ORIGIN }), ENV);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Range');
  });
});

describe('ridges geojson', () => {
  it('serves only the ridges file as geojson', async () => {
    const bucket: R2Like = {
      head: async () => ({ size: 3 }) as never,
      get: async () => ({ size: 3, httpEtag: '"e"', body: 'abc' }) as never,
    };
    const mk = (path: string) => new Request(`https://w.dev${path}`, { headers: { Origin: 'https://marcorobol.github.io' } });
    const env = { ALLOWED_ORIGINS: 'https://marcorobol.github.io', DEM_BUCKET: bucket };
    const ok = await handleDem(mk('/dem/ridges-alps.geojson'), env);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('application/geo+json');
    expect((await handleDem(mk('/dem/other.geojson'), env)).status).toBe(404);
  });
});
