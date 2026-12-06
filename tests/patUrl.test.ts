import { describe, expect, it } from 'vitest';
import { resolvePatUrl } from '../src/lib/patUrl';

const PATH = '/proxy/pat-wms/ecw-rgb-2015/wms?REQUEST=GetMap&BBOX=1,2,3,4';

describe('resolvePatUrl', () => {
  it('stays same-origin without a proxy base', () => {
    expect(resolvePatUrl(PATH, 'http://localhost:5173').href).toBe(`http://localhost:5173${PATH}`);
    expect(resolvePatUrl(PATH, 'http://localhost:5173', '  ').href).toBe(`http://localhost:5173${PATH}`);
  });

  it('accepts a relative worker base (dev proxy)', () => {
    expect(resolvePatUrl(PATH, 'http://127.0.0.1:5175', '/cf-worker').href).toBe(
      'http://127.0.0.1:5175/cf-worker/ecw-rgb-2015/wms?REQUEST=GetMap&BBOX=1,2,3,4',
    );
  });

  it('rewrites the local prefix to the worker base (trailing slash tolerated)', () => {
    const want = 'https://pat.example.workers.dev/ecw-rgb-2015/wms?REQUEST=GetMap&BBOX=1,2,3,4';
    expect(resolvePatUrl(PATH, 'https://x.github.io', 'https://pat.example.workers.dev').href).toBe(want);
    expect(resolvePatUrl(PATH, 'https://x.github.io', 'https://pat.example.workers.dev/').href).toBe(want);
  });
});
