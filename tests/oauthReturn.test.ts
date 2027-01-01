import { describe, expect, it } from 'vitest';
import { appReturnUrl, isAppReturn, returnSearch } from '../src/native/oauthReturn';

describe('ritorno del collegamento nell’app Android', () => {
  it('riconosce solo i ritorni destinati all’app', () => {
    expect(isAppReturn('?code=1&state=icu-abc-app')).toBe(true);
    expect(isAppReturn('?error=access_denied&state=0f-app')).toBe(true);
    expect(isAppReturn('?code=1&state=icu-abc')).toBe(false);
    expect(isAppReturn('?state=icu-abc-app')).toBe(false);
  });
  it('porta i parametri dal sito all’app', () => {
    const search = '?code=a%2Fb&state=icu-x-app';
    expect(returnSearch(appReturnUrl(search))).toBe(search);
    expect(returnSearch('https://segui.example/abc')).toBeNull();
    expect(returnSearch('org.alpineearth3d.app://oauth?code=1&state=web')).toBeNull();
  });
});
