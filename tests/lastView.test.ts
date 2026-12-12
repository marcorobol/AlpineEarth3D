import { describe, expect, it } from 'vitest';
import { parseLastView } from '../src/lib/lastView';

describe('ultima inquadratura', () => {
  it('legge un valore valido', () => {
    const v = { center: [11.76, 46.56], zoom: 13.2, pitch: 60, bearing: -25 };
    expect(parseLastView(JSON.stringify(v))).toEqual(v);
  });
  it('scarta assente, rotto o fuori intervallo', () => {
    expect(parseLastView(null)).toBeNull();
    expect(parseLastView('{')).toBeNull();
    expect(parseLastView(JSON.stringify({ center: [11, 46], zoom: 13 }))).toBeNull();
    expect(parseLastView(JSON.stringify({ center: [200, 46], zoom: 13, pitch: 0, bearing: 0 }))).toBeNull();
    expect(parseLastView(JSON.stringify({ center: [11, 46], zoom: 13, pitch: 90, bearing: 0 }))).toBeNull();
  });
});
