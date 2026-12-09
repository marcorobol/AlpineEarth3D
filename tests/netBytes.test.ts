import { describe, expect, it } from 'vitest';
import { fmtMB } from '../src/lib/netBytes';

describe('downloaded data', () => {
  it('decimal megabytes, one decimal below 10 MB', () => {
    expect(fmtMB(0)).toBe('0 MB');
    expect(fmtMB(1_234_567)).toBe('1,2 MB');
    expect(fmtMB(123_456_789)).toBe('123 MB');
  });
});
