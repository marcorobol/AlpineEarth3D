import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { RELEASE_NOTES } from '../src/releaseNotes';
import { compareVersions, notesSince } from '../src/ui/whatsNew';

const notes = ['0.10.0', '0.7.0', '0.6.0'].map((version) => ({ version, items: ['x'] }));
const versions = (l: { version: string }[]) => l.map((n) => n.version);

describe('novità di versione', () => {
  it('confronta i numeri, non il testo', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
  });

  it('mostra ciò che è uscito dopo l’ultima versione aperta, fino a quella in uso', () => {
    expect(versions(notesSince(notes, '0.10.0', '0.6.0', true))).toEqual(['0.10.0', '0.7.0']);
    expect(versions(notesSince(notes, '0.7.0', '0.7.0', true))).toEqual([]);
    expect(versions(notesSince(notes, '0.7.0', null, true))).toEqual(['0.7.0', '0.6.0']);
    expect(notesSince(notes, '0.7.0', null, false)).toEqual([]);
  });

  it('la versione in package.json ha le sue note', () => {
    expect(versions(RELEASE_NOTES)).toContain(pkg.version);
  });
});
