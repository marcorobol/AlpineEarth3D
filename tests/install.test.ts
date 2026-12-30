import { describe, expect, it } from 'vitest';
import { canOffer, isIos, LATER_MS } from '../src/offline/install';

describe('proposta di installazione', () => {
  it('dopo la chiusura torna solo dopo un mese', () => {
    expect(canOffer(null, 1000)).toBe(true);
    expect(canOffer('1000', 1000 + LATER_MS - 1)).toBe(false);
    expect(canOffer('1000', 1000 + LATER_MS)).toBe(true);
  });
  it('riconosce iPhone e iPad, non un Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
  });
});
