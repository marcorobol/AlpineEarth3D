import { describe, expect, it } from 'vitest';
import { validPoint } from '../src/live/track';
import { gpx } from '../src/native/recorder';

describe('registrazione', () => {
  it('scrive un GPX con quota e ora, a tratti', () => {
    const out = gpx([[0, 46, 11, 1500], [5000, 46.001, 11.001, null], [10 * 3_600_000, 47, 11, 900]], 'Prova');
    expect(out.match(/<trkseg>/g)).toHaveLength(2);
    expect(out).toContain('<trkpt lat="46" lon="11"><ele>1500</ele><time>1970-01-01T00:00:00.000Z</time></trkpt>');
    expect(out).toContain('<trkpt lat="46.001" lon="11.001"><time>');
  });
  it('il server controlla i punti inviati a blocchi', () => {
    expect(validPoint(46, 11, 1000, null, 2000)).toEqual([1000, 46, 11, null]);
    expect(validPoint('46', 11, 1000, 1, 2000)).toBeNull();
  });
});
