import { filterByCategory } from '../src/strava/activities';
import { describe, expect, it } from 'vitest';
import { readZipEntry, readZipIndex } from '../src/activities/zip';
import { decompress, isGzip, maybeGunzip } from '../src/activities/decompress';
import { parseGpx, parseTcx } from '../src/activities/xml';
import { fitSportName, parseFit } from '../src/activities/fit';
import { parseCsv, parseCsvDate, parseLooseNumber, stravaCsvIndex } from '../src/activities/csv';
import { elevationGainM, haversineM, lengthM, movingTimeS, simplify } from '../src/activities/geo';
import { normalizeSport } from '../src/activities/sports';
import { buildActivity, importFiles, localStamp, SIMPLIFY_M, type ImportedActivity } from '../src/activities/importer';
import { approxSize, MemoryActivityStore, mergeActivities, sortActivities } from '../src/activities/store';
import { decodePolyline, encodePolyline } from '../src/strava/polyline';
import { sportCategory, toFeature } from '../src/strava/activities';
import { trackLayerIds, trackLayers } from '../src/activities/layers';
import { STRAVA_LAYER_IDS } from '../src/strava/layers';
import { csvRow, gzipSync, makeFit, makeGpx, makeTcx, makeZip, pordoiTrack, STRAVA_CSV_HEADER, wanderTrack } from './fixtures/activityFiles';

const enc = (s: string) => new TextEncoder().encode(s);
const named = (name: string, data: Uint8Array | string) => new File([typeof data === 'string' ? data : (data as Uint8Array<ArrayBuffer>)], name);
const T0 = Date.UTC(2026, 6, 12, 6, 30, 0);

describe('zip', () => {
  it('reads the central directory and inflates or copies entries', async () => {
    const big = enc('x'.repeat(5000) + 'fine');
    const zip = new Blob([makeZip([{ name: 'export/activities.csv', data: enc('a,b\n1,2\n') }, { name: 'export/activities/1.gpx.gz', data: big }, { name: 'stored.txt', data: enc('ciao'), store: true }], { comment: 'commento' })]);
    const entries = await readZipIndex(zip);
    expect(entries.map((e) => [e.name, e.method, e.size])).toEqual([
      ['export/activities.csv', 8, 8],
      ['export/activities/1.gpx.gz', 8, 5004],
      ['stored.txt', 0, 4],
    ]);
    expect(new TextDecoder().decode(await readZipEntry(zip, entries[1]))).toMatch(/x+fine$/);
    expect(new TextDecoder().decode(await readZipEntry(zip, entries[2]))).toBe('ciao');
  });

  it('follows the ZIP64 end records', async () => {
    const zip = new Blob([makeZip([{ name: 'a.txt', data: enc('zip64') }], { zip64: true })]);
    const [e] = await readZipIndex(zip);
    expect(new TextDecoder().decode(await readZipEntry(zip, e))).toBe('zip64');
  });

  it('rejects files that are not zips', async () => {
    await expect(readZipIndex(new Blob([enc('non sono uno zip, solo testo abbastanza lungo')]))).rejects.toThrow('non è un archivio ZIP');
  });
});

describe('gzip', () => {
  it('detects and inflates gzip, leaves other bytes alone', async () => {
    const gz = new Uint8Array(gzipSync(enc('<gpx/>')));
    expect(isGzip(gz)).toBe(true);
    expect(new TextDecoder().decode(await maybeGunzip(gz))).toBe('<gpx/>');
    expect(await maybeGunzip(enc('<gpx/>'))).toEqual(enc('<gpx/>'));
    expect(new TextDecoder().decode(await decompress(gz, 'gzip'))).toBe('<gpx/>');
  });
});

describe('GPX and TCX', () => {
  const pts = pordoiTrack(T0, 5);
  it('reads points, name, type and entities from GPX', () => {
    const t = parseGpx(makeGpx(pts, { name: 'Pordoi &amp; Sella', type: 'cycling' }));
    expect(t.points).toHaveLength(5);
    expect(t.points[0][0]).toBeCloseTo(pts[0][0], 6);
    expect(t.points[0][1]).toBeCloseTo(pts[0][1], 6);
    expect(t.points[4][2]).toBeCloseTo(pts[4][2], 1);
    expect(t.points[0][3]).toBe(T0);
    expect(t.name).toBe('Pordoi & Sella');
    expect(t.sport).toBe('cycling');
  });

  it('accepts namespace prefixes, single quotes, self-closing points and skips 0,0', () => {
    const xml = `<gpx:gpx><gpx:trk><gpx:name><![CDATA[Giro <prova>]]></gpx:name><gpx:trkseg>
      <gpx:trkpt lon='11.8' lat='46.5'/><gpx:trkpt lat="0" lon="0"/><gpx:trkpt lat="46.51" lon="11.81"><gpx:name>punto</gpx:name></gpx:trkpt>
      </gpx:trkseg></gpx:trk></gpx:gpx>`;
    const t = parseGpx(xml);
    expect(t.points.map((p) => [p[0], p[1]])).toEqual([
      [11.8, 46.5],
      [11.81, 46.51],
    ]);
    expect(Number.isNaN(t.points[0][2])).toBe(true);
    expect(t.name).toBe('Giro <prova>');
  });

  it('falls back to route points', () => {
    expect(parseGpx('<gpx><rte><rtept lat="46" lon="11"/><rtept lat="46.1" lon="11.1"/></rte></gpx>').points).toHaveLength(2);
  });

  it('reads TCX with leading spaces, without taking the device name as activity name', () => {
    const t = parseTcx(makeTcx(pts, 'Running'));
    expect(t.points).toHaveLength(5);
    expect(t.points[2][2]).toBeCloseTo(pts[2][2], 6);
    expect(t.points[1][3]).toBe(pts[1][3]);
    expect(t.sport).toBe('Running');
    expect(t.name).toBeUndefined();
  });
});

describe('FIT', () => {
  const pts = pordoiTrack(T0, 20, 7);
  it('decodes records (semicircles, enhanced altitude, timestamps), session sport and totals, skipping developer fields', () => {
    const t = parseFit(makeFit(pts, { sport: 2, sub: 8, distanceM: 4321.5, gainM: 812, timerS: 3600, compressed: true }));
    expect(t.points).toHaveLength(20);
    for (const i of [0, 7, 19]) {
      expect(t.points[i][0]).toBeCloseTo(pts[i][0], 6);
      expect(t.points[i][1]).toBeCloseTo(pts[i][1], 6);
      expect(t.points[i][2]).toBeCloseTo(pts[i][2], 0);
      expect(t.points[i][3]).toBe(Math.round(pts[i][3] / 1000) * 1000);
    }
    expect(t.sport).toBe('MountainBikeRide');
    expect(t.summary).toMatchObject({ distanceM: 4321.5, gainM: 812, movingS: 3600, startMs: T0 });
  });

  it('reads big-endian records and ignores invalid totals', () => {
    const t = parseFit(makeFit(pts, { sport: 17, bigEndian: true }));
    expect(t.points).toHaveLength(20);
    expect(t.points[3][1]).toBeCloseTo(pts[3][1], 6);
    expect(t.sport).toBe('Hike');
    expect(t.summary?.distanceM).toBeUndefined();
  });

  it('rejects non-FIT data and maps sports', () => {
    expect(() => parseFit(enc('certamente non un file FIT'))).toThrow('non è un file FIT');
    expect(fitSportName(1, 3)).toBe('TrailRun');
    expect(fitSportName(13, 37)).toBe('BackcountrySki');
    expect(fitSportName(35, 0)).toBe('Snowshoe');
    expect(fitSportName(99, 0)).toBe('Workout');
  });
});

describe('activities.csv', () => {
  it('parses quoted fields with commas, quotes and newlines, CRLF and BOM', () => {
    expect(parseCsv('﻿a,b,c\r\n"x, y","di ""lui""","riga\nnuova"\r\n1,,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'di "lui"', 'riga\nnuova'],
      ['1', '', '3'],
    ]);
  });

  it('indexes rows by file name, keeping repeated Distance/Elapsed columns', () => {
    const text = [
      STRAVA_CSV_HEADER,
      csvRow({ id: 1234567890, date: 'Jul 12, 2026, 6:30:00 AM', name: 'Sella Ronda, in senso orario', type: 'Mountain Bike Ride', file: 'activities/3517781504.fit.gz', km: 1234.5, movingS: 3600, gainM: 812 }),
      csvRow({ id: 42, date: 'Jul 13, 2026, 1:05:09 PM', name: 'Manuale', type: 'Hike', file: '', km: 3, movingS: 10, gainM: 0 }),
      csvRow({ id: 43, date: 'Jul 13, 2026, 1:05:09 PM', name: 'Rotta', type: 'Hike', file: '#error#', km: 3, movingS: 10, gainM: 0 }),
    ].join('\n');
    const idx = stravaCsvIndex(text);
    expect([...idx.keys()]).toEqual(['3517781504.fit.gz']);
    expect(idx.get('3517781504.fit.gz')).toMatchObject({ stravaId: 1234567890, name: 'Sella Ronda, in senso orario', type: 'Mountain Bike Ride', movingS: 3600, gainM: 812, elapsedS: [4200, 4200] });
    expect(idx.get('3517781504.fit.gz')!.distances).toEqual([1234.5, 1234500]);
  });

  it('finds the file column by content when headers are unknown', () => {
    const idx = stravaCsvIndex('Kennung,Datei\n7,activities/9.gpx\n');
    expect(idx.get('9.gpx')).toMatchObject({ file: '9.gpx', distances: [] });
    expect(idx.get('9.gpx')!.stravaId).toBeUndefined();
  });

  it('parses loose numbers and dates', () => {
    expect(parseLooseNumber('1,234.5')).toBe(1234.5);
    expect(parseLooseNumber('1.234,5')).toBe(1234.5);
    expect(parseLooseNumber('12,5')).toBe(12.5);
    expect(parseLooseNumber('12,345')).toBe(12345);
    expect(parseLooseNumber('')).toBeNaN();
    expect(parseCsvDate('Jul 12, 2026, 6:30:00 AM')).toBe(T0);
    expect(parseCsvDate('Jul 12, 2026, 12:05:00 AM')).toBe(Date.UTC(2026, 6, 12, 0, 5));
    expect(parseCsvDate('Jul 12, 2026, 6:30:00 PM')).toBe(Date.UTC(2026, 6, 12, 18, 30));
    expect(parseCsvDate('2026-07-12 06:30:00')).toBe(T0);
    expect(parseCsvDate('12 luglio')).toBeNaN();
  });
});

describe('geometry', () => {
  it('measures distance, gain with hysteresis, moving time', () => {
    expect(haversineM([11.8, 46.5], [11.8, 46.501])).toBeCloseTo(111.2, 0);
    const noisy: [number, number, number, number][] = [0, 2, -1, 3, 1, 10, 8, 20].map((z, i) => [11.8, 46.5 + i * 0.001, 1000 + z, T0 + i * 60_000]);
    expect(elevationGainM(noisy)).toBe(18); // banda di ±2 m: 1000 → 1018, il rumore iniziale non conta
    expect(elevationGainM([[11, 46, NaN, NaN]])).toBeNaN();
    expect(movingTimeS(noisy)).toBe(420);
    const paused = [...noisy.slice(0, 2), [11.8, 46.501, 1000, T0 + 3_600_000] as [number, number, number, number]];
    expect(movingTimeS(paused)).toBe(60);
  });

  it('simplifies with Douglas-Peucker in metres, keeping ends and real corners', () => {
    const line: [number, number][] = [];
    for (let i = 0; i <= 1000; i++) line.push([11.8 + i * 1e-5, 46.5 + (i % 2 ? 1e-6 : 0)]); // rumore di 0,1 m
    line.push([11.81, 46.51]); // svolta netta
    const s = simplify(line, 5);
    expect(s).toEqual([line[0], line[1000], line[1001]]);
    expect(simplify(line.slice(0, 2), 5)).toHaveLength(2);
    // Nessun punto originale più lontano della tolleranza dalla linea semplificata (verifica grossolana sui vertici).
    const zig = pordoiTrack(T0, 2000, 1).map((p) => [p[0], p[1]]);
    const z = simplify(zig, SIMPLIFY_M);
    expect(z.length).toBeLessThan(zig.length / 3);
    expect(lengthM(z)).toBeGreaterThan(lengthM(zig) * 0.9); // il rumore di ~1 m allunga la traccia originale
  });

  it('encodes polylines that decode back within 1e-5°', () => {
    const pts: [number, number][] = [
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ];
    expect(encodePolyline(pts)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@'); // esempio ufficiale Google
    const track = pordoiTrack(T0, 50).map((p) => [p[0], p[1]]);
    decodePolyline(encodePolyline(track)).forEach((p, i) => {
      expect(Math.abs(p[0] - track[i][0])).toBeLessThanOrEqual(5e-6 + 1e-12);
      expect(Math.abs(p[1] - track[i][1])).toBeLessThanOrEqual(5e-6 + 1e-12);
    });
  });
});

describe('sports', () => {
  it('normalises names from csv, GPX, TCX and Italian', () => {
    expect(normalizeSport('Mountain Bike Ride')).toBe('MountainBikeRide');
    expect(normalizeSport('E-Bike Ride')).toBe('EBikeRide');
    expect(normalizeSport('mountain_biking')).toBe('MountainBikeRide');
    expect(normalizeSport('Biking')).toBe('Ride');
    expect(normalizeSport('Backcountry Ski')).toBe('BackcountrySki');
    expect(normalizeSport('Sci alpinismo')).toBe('BackcountrySki');
    expect(normalizeSport('Rock Climb')).toBe('RockClimbing');
    expect(normalizeSport('Yoga')).toBe('Yoga');
    expect(normalizeSport(undefined)).toBe('Workout');
    expect(sportCategory(normalizeSport('Trail Run'))).toBe('corsa');
  });
});

describe('import', () => {
  it('builds an activity from file data, preferring csv values and picking the matching distance column', () => {
    const pts = pordoiTrack(T0, 300, 10);
    const measured = lengthM(pts);
    const a = buildActivity('9.gpx', parseGpx(makeGpx(pts, { name: 'Dal file', type: 'hiking' })), {
      stravaId: 77,
      name: 'Dal csv',
      type: 'Hike',
      distances: [measured / 1000, measured * 1.02],
      elapsedS: [],
      gainM: 700,
      movingS: 2900,
      file: '9.gpx',
    })!;
    expect(a).toMatchObject({ id: `t${T0 / 1000}`, stravaId: 77, name: 'Dal csv', sport: 'Hike', gainM: 700, movingS: 2900, distanceM: Math.round(measured * 1.02), file: '9.gpx', start: localStamp(T0) });
    expect(a.points).toBeLessThan(300);
    expect(toFeature(a)!.properties.stravaId).toBe(77);
  });

  it('derives everything from the file without csv', () => {
    const pts = pordoiTrack(T0, 300, 10);
    const a = buildActivity('giro.gpx', parseGpx(makeGpx(pts, { type: 'hiking' })))!;
    expect(a.name).toBe('giro');
    expect(a.sport).toBe('Hike');
    expect(a.stravaId).toBeUndefined();
    expect(a.distanceM).toBe(Math.round(lengthM(pts)));
    expect(a.gainM).toBeGreaterThan(760);
    expect(a.gainM).toBeLessThan(800);
    expect(a.movingS).toBeGreaterThan(2600); // 2.990 s registrati, qualche tratto sotto 0,5 m/s
    expect(a.movingS).toBeLessThanOrEqual(2990);
    expect(toFeature(a)!.properties.stravaId).toBeUndefined();
    expect(buildActivity('x.gpx', { points: [] })).toBeNull();
    // Senza tempi: id dal nome del file, data vuota.
    expect(buildActivity('senza.gpx', parseGpx(makeGpx(pts, { noTime: true })))).toMatchObject({ id: 'fsenza.gpx', start: '', movingS: 0 });
  });

  it('imports a Strava-like archive and loose files, matching csv rows by file name', async () => {
    const t1 = T0;
    const t2 = T0 + 86_400_000;
    const t3 = T0 + 2 * 86_400_000;
    const csv = [
      STRAVA_CSV_HEADER,
      csvRow({ id: 111, date: 'Jul 12, 2026, 6:30:00 AM', name: 'Pordoi in MTB', type: 'Mountain Bike Ride', file: 'activities/501.fit.gz', km: 5, movingS: 3000, gainM: 790 }),
      csvRow({ id: 222, date: 'Jul 13, 2026, 6:30:00 AM', name: 'Sass Pordoi', type: 'Hike', file: 'activities/502.gpx.gz', km: 5, movingS: 4000, gainM: 780 }),
      csvRow({ id: 333, date: 'Jul 14, 2026, 6:30:00 AM', name: 'Corsetta', type: 'Trail Run', file: 'activities/503.tcx.gz', km: 5, movingS: 2000, gainM: 770 }),
      csvRow({ id: 444, date: 'Jul 15, 2026, 6:30:00 AM', name: 'Palestra', type: 'Weight Training', file: '', km: 0, movingS: 2000, gainM: 0 }),
    ].join('\n');
    const zip = makeZip([
      { name: 'export_1/activities.csv', data: enc(csv) },
      { name: 'export_1/activities/501.fit.gz', data: new Uint8Array(gzipSync(makeFit(pordoiTrack(t1, 100), { sport: 2, sub: 8 }))) },
      { name: 'export_1/activities/502.gpx.gz', data: new Uint8Array(gzipSync(enc(makeGpx(pordoiTrack(t2, 100))))) },
      { name: 'export_1/activities/503.tcx.gz', data: new Uint8Array(gzipSync(enc(makeTcx(pordoiTrack(t3, 100), 'Running')))) },
      { name: 'export_1/activities/504.fit.gz', data: new Uint8Array(gzipSync(enc('rotto'))) },
      { name: 'export_1/media/foto.jpg', data: enc('jpeg') },
    ]);
    const progress: number[] = [];
    const r = await importFiles([named('export_1.zip', zip), named('garmin.gpx', makeGpx(pordoiTrack(T0 + 9e8, 50), { name: 'Garmin' })), named('note.txt', 'x')], (d) => progress.push(d));
    expect(r.csvRows).toBe(3);
    const byName = Object.fromEntries(r.activities.map((a) => [a.name, a]));
    expect(Object.keys(byName).sort()).toEqual(['Corsetta', 'Garmin', 'Pordoi in MTB', 'Sass Pordoi']);
    expect(byName['Pordoi in MTB']).toMatchObject({ stravaId: 111, sport: 'MountainBikeRide', gainM: 790, movingS: 3000, file: '501.fit.gz' });
    expect(byName['Corsetta']).toMatchObject({ stravaId: 333, sport: 'TrailRun' });
    expect(byName['Garmin'].stravaId).toBeUndefined();
    expect(r.skipped.map((s) => s.file).sort()).toEqual(['504.fit.gz', 'note.txt']);
    expect(progress.at(-1)).toBe(5);
  });
});

describe('storage', () => {
  const act = (id: string, start: string, extra: Partial<ImportedActivity> = {}): ImportedActivity => ({
    id,
    name: id,
    sport: 'Hike',
    start,
    distanceM: 1000,
    gainM: 100,
    movingS: 600,
    polyline: '_p~iF~ps|U_ulLnnqC',
    file: `${id}.gpx`,
    points: 2,
    ...extra,
  });

  it('merges re-imports, keeping Strava id and csv data over a bare file of the same activity', () => {
    const old = act('t1', '2026-07-12T08:30:00Z', { stravaId: 9, name: 'Dal csv' });
    const r = mergeActivities(new Map([[old.id, old]]), [act('t1', '2026-07-12T08:30:00Z', { name: 'file' }), act('t2', '2026-07-13T08:30:00Z'), act('t2', '2026-07-13T08:30:00Z')]);
    expect(r).toMatchObject({ added: 1, updated: 1 });
    expect(r.merged[0]).toMatchObject({ stravaId: 9, name: 'Dal csv' });
    const r2 = mergeActivities(new Map([[old.id, old]]), [act('t1', '2026-07-12T08:30:00Z', { stravaId: 10, name: 'nuovo' })]);
    expect(r2.merged[0]).toMatchObject({ stravaId: 10, name: 'nuovo' });
  });

  it('stores, sorts and clears', async () => {
    const s = new MemoryActivityStore();
    await s.putMany([act('a', '2026-01-01T00:00:00Z'), act('b', '2026-02-01T00:00:00Z')]);
    await s.putMany([act('a', '2026-01-01T00:00:00Z', { name: 'A2' })]);
    const all = sortActivities(await s.all());
    expect(all.map((a) => a.name)).toEqual(['b', 'A2']);
    await s.clear();
    expect(await s.all()).toEqual([]);
  });

  it('keeps 1,000 realistic activities in a few MB', () => {
    // 1.000 attività di 1–3 ore con un punto al secondo (come i FIT dei dispositivi), semplificate a 5 m.
    const list: ImportedActivity[] = [];
    let raw = 0;
    for (let i = 0; i < 1000; i++) {
      const pts = wanderTrack(T0 + i * 86_400_000, 3600 + (i % 3) * 3600, i + 1, i % 2 ? 1.3 : 5);
      raw += pts.length;
      const a = buildActivity(`${i}.fit`, { points: pts, sport: 'Hike' })!;
      list.push(a);
    }
    const chars = approxSize(list);
    const kept = list.reduce((n, a) => n + a.points, 0);
    // Misura riportata in CHANGELOG/PROJECT: punti tenuti e spazio.
    console.log(`1.000 attività: ${raw} punti → ${kept} dopo Douglas-Peucker ${SIMPLIFY_M} m; ${(chars / 1e6).toFixed(2)} MB JSON`);
    expect(chars).toBeLessThan(10e6);
  });
});

describe('layers', () => {
  it('builds per-prefix layer ids and keeps the Strava ids unchanged', () => {
    const ids = trackLayerIds('mytracks');
    expect(ids.all).toEqual(['mytracks-heat-glow', 'mytracks-heat-core', 'mytracks-casing', 'mytracks-tracks', 'mytracks-hit']);
    expect(trackLayers(ids, { tracks: true, heat: false }).map((l) => [l.id, l.layout?.visibility])).toEqual([
      ['mytracks-heat-glow', 'none'],
      ['mytracks-heat-core', 'none'],
      ['mytracks-casing', 'visible'],
      ['mytracks-tracks', 'visible'],
      ['mytracks-hit', 'visible'],
    ]);
    expect(STRAVA_LAYER_IDS).toEqual(['strava-heat-glow', 'strava-heat-core', 'strava-casing', 'strava-tracks', 'strava-hit']);
  });
});

describe('sci fuori pista', () => {
  it.each(['Sci fuori pista', 'Sci fuoripista', 'sci_fuoripista', 'Freeride', 'Off-piste skiing', 'Ski Mountaineering'])('%s → BackcountrySki → Sci', (raw) => {
    expect(normalizeSport(raw)).toBe('BackcountrySki');
    expect(sportCategory(normalizeSport(raw))).toBe('inverno');
  });
  it('a generic "Sci" is skiing, not "Altro"', () => expect(sportCategory(normalizeSport('Sci'))).toBe('inverno'));
});

describe('sport chosen by hand', () => {
  it('a new import of the same activity keeps it', () => {
    const old = { id: 't1', name: 'a', sport: 'BackcountrySki', sportByUser: true, start: '', distanceM: 1, gainM: 0, movingS: 0, polyline: 'x', file: 'a.gpx', points: 2 };
    const { merged } = mergeActivities(new Map([['t1', old]]), [{ ...old, sport: 'AlpineSki', sportByUser: undefined, name: 'b' }]);
    expect(merged[0]).toMatchObject({ sport: 'BackcountrySki', sportByUser: true, name: 'b' });
  });
});

describe('sport names found in files', () => {
  it('«Sci Back-country» is ski touring', () => {
    expect(normalizeSport('Sci Back-country')).toBe('BackcountrySki');
  });
});

describe('deleting one activity', () => {
  it('removes only that one from the store', async () => {
    const store = new MemoryActivityStore();
    const a = { id: 't1', name: 'a', sport: 'Hike', start: '', distanceM: 1, gainM: 0, movingS: 0, polyline: 'x', file: 'a.gpx', points: 2 };
    await store.putMany([a, { ...a, id: 't2' }]);
    await store.delete('t1');
    expect((await store.all()).map((x) => x.id)).toEqual(['t2']);
  });
});

describe('filtering by the legend', () => {
  it('no choice shows everything, a choice only those categories', () => {
    const list = [{ sport: 'Hike' }, { sport: 'BackcountrySki' }, { sport: 'Workout' }];
    expect(filterByCategory(list, new Set())).toHaveLength(3);
    expect(filterByCategory(list, new Set(['inverno', 'altro'] as const))).toEqual([{ sport: 'BackcountrySki' }, { sport: 'Workout' }]);
  });
});
