import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elevationText, expired, parseBulletin, warningService } from '../src/avalanche/bulletin';
import { tileRule } from '../src/sw/policy';

const bulletin = {
  bulletins: [
    {
      publicationTime: '2026-12-24T06:31:00Z',
      validTime: { startTime: '2026-12-23T16:00:00Z', endTime: '2026-12-24T16:00:00Z' },
      regions: [{ regionID: 'IT-32-TN-01', name: 'Zona A' }],
      dangerRatings: [
        { mainValue: 'moderate', elevation: { upperBound: 'treeline' } },
        { mainValue: 'considerable', elevation: { lowerBound: '2200' }, validTimePeriod: 'later' },
      ],
      avalancheProblems: [{ problemType: 'wind_slab', aspects: ['N', 'NW'], elevation: { lowerBound: 'treeline' } }],
      avalancheActivity: { highlights: 'Attenzione.<br/>Neve ventata.' },
    },
  ],
};

describe('bollettino valanghe', () => {
  it('per zona: grado massimo, fasce di quota, problemi in italiano e testi invariati', () => {
    const r = parseBulletin(bulletin).get('IT-32-TN-01')!;
    expect(r.level).toBe(3);
    expect(r.ratings.map((x) => x.where)).toEqual(['sotto il limite del bosco', 'sopra 2200 m, più tardi']);
    expect(r.problems[0]).toBe('neve ventata (sopra il limite del bosco, esposizioni N NO)');
    expect(r.texts).toEqual([{ title: 'In breve', text: 'Attenzione.\nNeve ventata.' }]);
    expect(() => parseBulletin({})).toThrow();
  });

  it('scade a fine validità; non si salva offline', () => {
    const r = parseBulletin(bulletin).get('IT-32-TN-01')!;
    expect(expired(r, Date.parse('2026-12-24T15:00:00Z'))).toBe(false);
    expect(expired(r, Date.parse('2026-12-24T16:00:01Z'))).toBe(true);
    expect(tileRule(new URL('https://avalanche.report/bulletins/latest/EUREGIO_it_CAAMLv6.json'))).toBeNull();
    expect(elevationText()).toBe('a tutte le quote');
    expect(warningService('IT-32-BZ-01-01')).toContain('Bolzano');
  });

  it('i confini hanno le zone delle tre province', () => {
    const g = JSON.parse(readFileSync('public/avalanche/euregio.geojson', 'utf8')) as { features: { properties: { id: string } }[] };
    const ids = g.features.map((f) => f.properties.id);
    for (const p of ['AT-07', 'IT-32-BZ', 'IT-32-TN']) expect(ids.some((i) => i.startsWith(p))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
