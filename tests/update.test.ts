import { describe, expect, it } from 'vitest';
import { isNewBuild } from '../src/offline/update';

describe('nuova versione', () => {
  it('solo se il commit pubblicato è diverso', () => {
    expect(isNewBuild('abc1234', { version: '0.6.0', commit: 'abc1234' })).toBe(false);
    expect(isNewBuild('abc1234', { version: '0.6.1', commit: 'def5678' })).toBe(true);
    expect(isNewBuild('abc1234', null)).toBe(false);
    expect(isNewBuild('abc1234', {})).toBe(false);
  });
});
