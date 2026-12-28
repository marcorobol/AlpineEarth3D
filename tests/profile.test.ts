import { describe, expect, it } from 'vitest';
import { parseBulletin } from '../src/avalanche/bulletin';
import { criticalProblems, matches } from '../src/profile/critical';
import { chain, climb, clipLine, lineLength, resample, type Line } from '../src/profile/geometry';

describe('geometria del profilo', () => {
  it('ritaglia nella tessera e dice da che lati il percorso esce', () => {
    const r = clipLine([{ x: -10, y: 50 }, { x: 50, y: 50 }, { x: 110, y: 50 }], 100);
    expect(r.parts).toEqual([[[0, 50], [50, 50], [100, 50]]]);
    expect(r.outside).toEqual([[-1, 0], [1, 0]]);
  });

  it('ricuce i pezzi in qualunque ordine e verso', () => {
    const a: Line = [[11, 46], [11.01, 46]];
    const b: Line = [[11.02, 46], [11.01, 46]];
    const [line, ...rest] = chain([b, a]);
    expect(rest).toEqual([]);
    expect(lineLength(line)).toBeCloseTo(lineLength(a) + lineLength(b), 0);
  });

  it('campiona a passo costante e conta la salita senza il rumore', () => {
    const s = resample([[11, 46], [11.01, 46]], 100);
    expect(s[0].at).toEqual([11, 46]);
    expect(s.at(-1)?.at[0]).toBeCloseTo(11.01, 6);
    expect(climb([100, 102, 99, 130, 128, 110])).toEqual({ up: 30, down: 20 });
  });
});

describe('tratti critici', () => {
  const report = parseBulletin({
    bulletins: [{ publicationTime: '', validTime: { startTime: '', endTime: '' }, regions: [{ regionID: 'x', name: 'x' }], avalancheProblems: [{ problemType: 'wind_slab', elevation: { lowerBound: 'treeline' }, aspects: ['N', 'NE'] }, { problemType: 'no_distinct_avalanche_problem' }] }],
  }).get('x')!;

  it('pendenza, esposizione e quota insieme', () => {
    expect(criticalProblems({ elevation: 2300, slope: 35, aspect: 10 }, report)).toEqual(['neve ventata']);
    for (const t of [{ elevation: 1800, slope: 35, aspect: 10 }, { elevation: 2300, slope: 25, aspect: 10 }, { elevation: 2300, slope: 35, aspect: 180 }]) expect(matches(t, report.hazards[0])).toBe(false);
    expect(criticalProblems({ elevation: 2300, slope: 35, aspect: 10 }, undefined)).toEqual([]);
  });
});
