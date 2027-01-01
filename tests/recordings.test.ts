import { describe, expect, it } from 'vitest';
import { altitudeProfile } from '../src/native/profile';
import { fileName } from '../src/native/recordings';

describe('registrazioni', () => {
  it('fa un nome di file dal nome dell’uscita', () => {
    expect(fileName('Uscita del 2 gen, 09:15')).toBe('Uscita-del-2-gen-09-15.gpx');
    expect(fileName('///')).toBe('uscita.gpx');
  });
});

describe('grafico del dislivello', () => {
  it('mette la quota lungo la distanza, con minimo e massimo', () => {
    const p = altitudeProfile([[0, 46, 11, 1000], [1, 46.001, 11, null], [2, 46.002, 11, 1100]])!;
    expect([p.min, p.max]).toEqual([1000, 1100]);
    expect(p.line).toBe('M0.0 58.0L300.0 2.0');
  });
  it('senza quote o senza strada non c’è grafico', () => {
    expect(altitudeProfile([[0, 46, 11, null], [1, 46.001, 11, null]])).toBeNull();
    expect(altitudeProfile([[0, 46, 11, 1000], [1, 46, 11, 1001]])).toBeNull();
  });
});
