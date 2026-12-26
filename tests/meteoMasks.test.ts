import { describe, expect, it } from 'vitest';
import { bounds, outsidePolygon, tileOf, tilePolygon } from '../src/weather/masks';

const box: [number, number][] = [[3, 33], [22, 33], [22, 49], [3, 49], [3, 33]];

describe('coperture del meteo', () => {
  it('fuori dal dominio: il mondo con un buco, in verso opposto', () => {
    const p = outsidePolygon(box);
    expect(p?.coordinates).toHaveLength(2);
    expect(p?.coordinates[1]).toEqual([...box].reverse());
    expect(outsidePolygon([...box].reverse())?.coordinates[1]).toEqual([...box].reverse());
  });

  it('un modello globale non ha un fuori', () => {
    expect(outsidePolygon([[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]])).toBeNull();
  });

  it('tessere: dall’indirizzo al rettangolo dentro il dominio', () => {
    expect(tileOf('om://https://x/a.om?variable=precipitation/5/17/11')).toBe('5/17/11');
    expect(tileOf('om://https://x/a.om?variable=precipitation')).toBeNull();
    const p = tilePolygon('5/17/11', bounds(box));
    expect(p && bounds(p.coordinates[0] as [number, number][])[0]).toBeCloseTo(11.25);
    expect(tilePolygon('5/0/0', bounds(box))).toBeNull();
  });
});
