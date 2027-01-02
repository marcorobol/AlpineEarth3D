import { describe, expect, it } from 'vitest';
import { ascentM, movingMs, segments, validPoint, type LivePoint } from '../src/live/track';
import { batteryText, clockTime, gpx, trackHealth } from '../src/native/recorder';

describe('registrazione', () => {
  it('scrive un GPX con quota e ora, a tratti', () => {
    const out = gpx([[0, 46, 11, 1500], [5000, 46.001, 11.001, null], [10 * 3_600_000, 47, 11, 900]], 'Prova');
    expect(out.match(/<trkseg>/g)).toHaveLength(2);
    expect(out).toContain('<trkpt lat="46" lon="11"><ele>1500</ele><time>1970-01-01T00:00:00.000Z</time></trkpt>');
    expect(out).toContain('<trkpt lat="46.001" lon="11.001"><time>');
  });
  it('dopo una pausa comincia un altro tratto, fuori da tempo e salita', () => {
    const points: LivePoint[] = [[0, 46, 11, 1000], [60_000, 46.001, 11, 1020], [600_000, 46.02, 11, 1500, 1], [660_000, 46.021, 11, 1511]];
    expect(segments(points).map((s) => s.length)).toEqual([2, 2]);
    expect(movingMs(points)).toBe(120_000);
    expect(ascentM(points)).toBe(31);
  });
  it('la salita ignora il tremolio del GPS', () => {
    const noisy = [1000, 1003, 999, 1002, 1000, 1012, 1008, 1025].map((alt, i): LivePoint => [i * 1000, 46, 11, alt]);
    expect(ascentM(noisy)).toBe(25);
  });
  it('dice quanta batteria è andata', () => {
    expect(batteryText(85, 82)).toBe('batteria: 3% usata (da 85 a 82%)');
    expect(batteryText(50, 60)).toBe('batteria in carica (60%)');
    expect(batteryText(-1, 60)).toBe('');
  });
  it('segnala buchi e interruzioni', () => {
    const points: LivePoint[] = [[0, 46, 11, null], [5_000, 46, 11, null], [605_000, 46.01, 11, null]];
    expect(trackHealth(points, 2, 615_000, true)).toBe('ultimo punto GPS 10 s fa · buco più lungo 10 min · interrotta e ripresa dal telefono 2 volte');
    expect(trackHealth(points.slice(0, 2), 0, 9_000, false)).toBe('');
  });
  it('scrive il tempo con i secondi', () => {
    expect([0, 65_000, 3_723_000].map(clockTime)).toEqual(['0:00:00', '0:01:05', '1:02:03']);
  });
  it('il server controlla i punti inviati a blocchi', () => {
    expect(validPoint(46, 11, 1000, null, 2000)).toEqual([1000, 46, 11, null]);
    expect(validPoint('46', 11, 1000, 1, 2000)).toBeNull();
  });
});
