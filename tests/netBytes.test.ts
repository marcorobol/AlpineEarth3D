import { describe, expect, it } from 'vitest';
import { fmtMB, installFetchCounter } from '../src/lib/netBytes';

describe('downloaded data', () => {
  it('decimal megabytes, one decimal below 10 MB', () => {
    expect(fmtMB(0)).toBe('0 MB');
    expect(fmtMB(1_234_567)).toBe('1,2 MB');
    expect(fmtMB(123_456_789)).toBe('123 MB');
  });
});

describe('fetch counter', () => {
  it('a HEAD request reports the file size but transfers nothing', async () => {
    const response = { url: 'https://example.org/a.om', headers: new Headers({ 'content-length': '1000' }) } as Response;
    const scope = { fetch: async () => response } as unknown as typeof globalThis;
    const total = installFetchCounter(scope, null);
    await scope.fetch('https://example.org/a.om', { method: 'HEAD' });
    await scope.fetch(new Request('https://example.org/a.om', { method: 'HEAD' }));
    expect(total.bytes).toBe(0);
    await scope.fetch('https://example.org/a.om');
    expect(total).toEqual({ bytes: 1000, requests: 3, offline: 0 });
  });
});
