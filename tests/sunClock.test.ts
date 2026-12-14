import { describe, expect, it } from 'vitest';
import { SunClock } from '../src/cesium/sunClock';

describe('SunClock', () => {
  it('il luogo cambia solo oltre ~0,3° e il fuso segue il luogo', () => {
    const c = new SunClock();
    expect(c.place(11.1, 46.1)).toBe(true);
    expect(c.zone).toBe('Europe/Rome');
    expect(c.place(11.2, 46.15)).toBe(false);
    expect(c.at).toEqual([11.1, 46.1]);
    expect(c.place(-119.5, 37.7)).toBe(true);
    expect(c.zone).toBe('America/Los_Angeles');
  });
  it('scelta l\'ora dall\'utente non si riporta più ad «adesso» cambiando fuso', () => {
    const c = new SunClock();
    c.place(11.1, 46.1);
    c.day = '2026-06-21';
    c.minutes = 600;
    c.touched = true;
    c.place(-119.5, 37.7);
    expect(c.day).toBe('2026-06-21');
    expect(c.minutes).toBe(600);
    expect(c.zoneLine()).toContain('Los Angeles');
  });
  it('il sole a mezzogiorno d\'estate sulle Alpi è alto e a sud', () => {
    const c = new SunClock();
    c.place(11.1, 46.1);
    c.day = '2026-06-21';
    c.minutes = 13 * 60 + 30;
    c.touched = true;
    const p = c.position();
    expect(p.altitude).toBeGreaterThan(60);
    expect(Math.abs(p.azimuth - 180)).toBeLessThan(25);
  });
});
