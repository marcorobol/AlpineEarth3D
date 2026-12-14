import { describe, expect, it } from 'vitest';
import { civilMinutes, civilToDate, sunPosition, sunTimes, todayCivil, zoneOffsetMinutes } from '../src/lib/sun';

// Trento: 46,07° N, 11,12° E.
const LAT = 46.07;
const LNG = 11.12;

describe('sunPosition', () => {
  it('a mezzogiorno solare il sole è a sud e alto quanto dicono declinazione e latitudine', () => {
    const noon = sunTimes('2026-06-21', LAT, LNG).noon;
    const p = sunPosition(civilToDate('2026-06-21', noon), LAT, LNG);
    expect(p.altitude).toBeCloseTo(90 - LAT + 23.44, 0); // ≈ 67,4°
    expect(Math.abs(p.azimuth - 180)).toBeLessThan(2);
  });

  it('solstizio d’inverno: sole basso (≈ 20,5°)', () => {
    const noon = sunTimes('2026-12-21', LAT, LNG).noon;
    expect(sunPosition(civilToDate('2026-12-21', noon), LAT, LNG).altitude).toBeCloseTo(90 - LAT - 23.44, 0);
  });

  it('equinozio: altezza a mezzogiorno ≈ 90° − latitudine', () => {
    const noon = sunTimes('2026-03-20', LAT, LNG).noon;
    expect(sunPosition(civilToDate('2026-03-20', noon), LAT, LNG).altitude).toBeCloseTo(90 - LAT, 0);
  });

  it('di mattina il sole è a est, di pomeriggio a ovest', () => {
    const am = sunPosition(civilToDate('2026-06-21', 8 * 60), LAT, LNG);
    const pm = sunPosition(civilToDate('2026-06-21', 18 * 60), LAT, LNG);
    expect(am.azimuth).toBeGreaterThan(60);
    expect(am.azimuth).toBeLessThan(120);
    expect(pm.azimuth).toBeGreaterThan(240);
    expect(pm.azimuth).toBeLessThan(300);
  });

  it('a mezzanotte è sotto l’orizzonte', () => {
    expect(sunPosition(civilToDate('2026-06-21', 0), LAT, LNG).altitude).toBeLessThan(0);
  });
});

describe('sunTimes', () => {
  const hm = (min: number | null): number => (min === null ? NaN : min / 60);

  it('21 giugno a Trento: alba verso le 5:25, tramonto verso le 21:10 (ora legale)', () => {
    const t = sunTimes('2026-06-21', LAT, LNG);
    expect(hm(t.sunrise)).toBeGreaterThan(5.2);
    expect(hm(t.sunrise)).toBeLessThan(5.6);
    expect(hm(t.sunset)).toBeGreaterThan(20.9);
    expect(hm(t.sunset)).toBeLessThan(21.4);
  });

  it('21 dicembre a Trento: alba verso le 7:50, tramonto verso le 16:30 (ora solare)', () => {
    const t = sunTimes('2026-12-21', LAT, LNG);
    expect(hm(t.sunrise)).toBeGreaterThan(7.6);
    expect(hm(t.sunrise)).toBeLessThan(8.1);
    expect(hm(t.sunset)).toBeGreaterThan(16.3);
    expect(hm(t.sunset)).toBeLessThan(16.8);
  });

  it('notte polare: né alba né tramonto', () => {
    const t = sunTimes('2026-12-21', 78, 15);
    expect(t.sunrise).toBeNull();
    expect(t.sunset).toBeNull();
  });
});

describe('ora civile', () => {
  it('Europe/Rome: +1 h d’inverno, +2 h d’estate', () => {
    expect(zoneOffsetMinutes(new Date('2026-12-21T12:00:00Z'))).toBe(60);
    expect(zoneOffsetMinutes(new Date('2026-06-21T12:00:00Z'))).toBe(120);
  });

  it('civilToDate e civilMinutes sono uno l’inverso dell’altro, anche nel giorno del cambio d’ora', () => {
    for (const day of ['2026-06-21', '2026-12-21', '2026-03-29', '2026-10-25']) {
      for (const min of [0, 200, 721, 1300]) {
        expect(civilMinutes(civilToDate(day, min))).toBe(min);
      }
    }
  });

  it('todayCivil dà la data nel fuso dell’interfaccia (a mezzanotte UTC in Italia è già l’ora 1 o 2)', () => {
    expect(todayCivil(new Date('2026-12-20T23:30:00Z'))).toBe('2026-12-21');
    expect(todayCivil(new Date('2026-06-21T12:00:00Z'))).toBe('2026-06-21');
  });
});

describe('timeZoneAt', () => {
  it('Alpi → Roma, Yosemite → Los Angeles, altrove fuso solare del meridiano', async () => {
    const { timeZoneAt } = await import('../src/lib/sun');
    expect(timeZoneAt(46.1, 11.1)).toBe('Europe/Rome');
    expect(timeZoneAt(69.6, 20.0)).toBe('Europe/Rome');
    expect(timeZoneAt(37.74, -119.6)).toBe('America/Los_Angeles');
    expect(timeZoneAt(40.0, -105.3)).toBe('America/Denver');
    expect(timeZoneAt(-33.9, 151.2)).toBe('Etc/GMT-10');
    expect(timeZoneAt(35.7, 139.7)).toBe('Etc/GMT-9');
  });
  it('a Yosemite l\'alba di giugno cade alle ~5:40 locali, non nel mezzo della notte', async () => {
    const { sunTimes, timeZoneAt } = await import('../src/lib/sun');
    const t = sunTimes('2026-06-21', 37.74, -119.6, timeZoneAt(37.74, -119.6));
    expect(t.sunrise! / 60).toBeGreaterThan(5);
    expect(t.sunrise! / 60).toBeLessThan(6.2);
    expect(t.sunset! / 60).toBeGreaterThan(20);
    expect(t.sunset! / 60).toBeLessThan(21.2);
  });
});

describe('zoneLabel e inUserZone', () => {
  it('etichette dei fusi', async () => {
    const { zoneLabel } = await import('../src/lib/sun');
    const inverno = new Date('2026-12-14T12:00:00Z');
    expect(zoneLabel('America/Los_Angeles', inverno)).toBe('Los Angeles (UTC−8)');
    expect(zoneLabel('Europe/Rome', inverno)).toBe('Italia (UTC+1)');
    expect(zoneLabel('Europe/Rome', new Date('2026-07-01T12:00:00Z'))).toBe('Italia (UTC+2)');
    expect(zoneLabel('Etc/GMT-10', inverno)).toBe('UTC+10');
  });
  it('ora equivalente nel fuso dell\'utente, con il cambio di giorno', async () => {
    const { inUserZone } = await import('../src/lib/sun');
    const at = new Date('2026-12-14T20:30:00Z'); // 12:30 a Los Angeles
    const r = inUserZone(at, 'America/Los_Angeles', 'Europe/Rome')!;
    expect(r.text).toBe('21:30');
    expect(r.dayShift).toBe(0);
    const tardi = new Date('2026-12-14T23:30:00Z'); // 15:30 a Los Angeles, 00:30 del giorno dopo a Roma
    const r2 = inUserZone(tardi, 'America/Los_Angeles', 'Europe/Rome')!;
    expect(r2.text).toBe('0:30');
    expect(r2.dayShift).toBe(1);
    expect(inUserZone(at, 'Europe/Rome', 'Europe/Rome')).toBeNull();
  });
});
