import { describe, expect, it } from 'vitest';
import { fileName } from '../src/native/recordings';

describe('registrazioni', () => {
  it('fa un nome di file dal nome dell’uscita', () => {
    expect(fileName('Uscita del 2 gen, 09:15')).toBe('Uscita-del-2-gen-09-15.gpx');
    expect(fileName('///')).toBe('uscita.gpx');
  });
});
