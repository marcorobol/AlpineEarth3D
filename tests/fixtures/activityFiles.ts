/**
 * Generatori di file di prova per l'importazione delle attività (test e script del browser): ZIP, FIT, GPX, TCX,
 * activities.csv nel formato dell'archivio Strava. Solo Node (zlib).
 */
import { crc32, deflateRawSync, gzipSync } from 'node:zlib';

export { gzipSync };

/** ZIP minimo (metodo 8 o 0), con indice centrale; `zip64` scrive anche i record ZIP64 di fine archivio. */
export function makeZip(files: { name: string; data: Uint8Array; store?: boolean }[], opts: { zip64?: boolean; comment?: string } = {}): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const data = f.store ? Buffer.from(f.data) : deflateRawSync(f.data);
    const crc = crc32(f.data);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0);
    loc.writeUInt16LE(20, 4);
    loc.writeUInt16LE(0x0800, 6);
    loc.writeUInt16LE(f.store ? 0 : 8, 8);
    loc.writeUInt32LE(crc, 14);
    loc.writeUInt32LE(data.length, 18);
    loc.writeUInt32LE(f.data.length, 22);
    loc.writeUInt16LE(name.length, 26);
    parts.push(loc, name, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(f.store ? 0 : 8, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += loc.length + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const comment = Buffer.from(opts.comment ?? '');
  const tail: Buffer[] = [];
  if (opts.zip64) {
    const rec = Buffer.alloc(56);
    rec.writeUInt32LE(0x06064b50, 0);
    rec.writeBigUInt64LE(44n, 4);
    rec.writeUInt16LE(45, 12);
    rec.writeUInt16LE(45, 14);
    rec.writeBigUInt64LE(BigInt(files.length), 24);
    rec.writeBigUInt64LE(BigInt(files.length), 32);
    rec.writeBigUInt64LE(BigInt(cd.length), 40);
    rec.writeBigUInt64LE(BigInt(offset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    loc.writeBigUInt64LE(BigInt(offset + cd.length), 8);
    loc.writeUInt32LE(1, 16);
    tail.push(rec, loc);
  }
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(opts.zip64 ? 0xffff : files.length, 8);
  eocd.writeUInt16LE(opts.zip64 ? 0xffff : files.length, 10);
  eocd.writeUInt32LE(opts.zip64 ? 0xffffffff : cd.length, 12);
  eocd.writeUInt32LE(opts.zip64 ? 0xffffffff : offset, 16);
  eocd.writeUInt16LE(comment.length, 20);
  return Uint8Array.from(Buffer.concat([...parts, cd, ...tail, eocd, comment]));
}

export const FIT_EPOCH_S = 631065600;

/** Punto per i generatori: [lng, lat, quota m, ms Unix]. */
export type Pt = [number, number, number, number];

/**
 * FIT con: sessione (sport, sub_sport, start_time, distanza, dislivello, tempo), record con timestamp e campo per
 * sviluppatori da saltare, e (se `compressed`) l'ultimo punto con intestazione a timestamp compresso e altitude
 * a 16 bit. Architettura little-endian; `bigEndian` per i record.
 */
export function makeFit(points: Pt[], o: { sport: number; sub?: number; distanceM?: number; gainM?: number; timerS?: number; compressed?: boolean; bigEndian?: boolean }): Uint8Array {
  const b: number[] = [];
  const u8 = (v: number) => b.push(v & 0xff);
  const u16 = (v: number, be = false) => (be ? b.push((v >> 8) & 0xff, v & 0xff) : b.push(v & 0xff, (v >> 8) & 0xff));
  const u32 = (v: number, be = false) => {
    const x = [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    b.push(...(be ? x.reverse() : x));
  };
  const semi = (deg: number) => Math.round((deg * 2 ** 31) / 180) | 0;
  const fitTs = (ms: number) => Math.round(ms / 1000) - FIT_EPOCH_S;
  // Definizione sessione (locale 0).
  u8(0x40);
  u8(0);
  u8(0);
  u16(18);
  u8(6);
  for (const [n, s, t] of [
    [2, 4, 0x86],
    [5, 1, 0],
    [6, 1, 0],
    [9, 4, 0x86],
    [22, 2, 0x84],
    [8, 4, 0x86],
  ])
    b.push(n, s, t);
  // Definizione record (locale 1) con un campo per sviluppatori di 2 byte.
  const be = Boolean(o.bigEndian);
  u8(0x61);
  u8(0);
  u8(be ? 1 : 0);
  u16(20, be);
  u8(4);
  for (const [n, s, t] of [
    [253, 4, 0x86],
    [0, 4, 0x85],
    [1, 4, 0x85],
    [78, 4, 0x86],
  ])
    b.push(n, s, t);
  b.push(1, 0, 2, 0);
  // Definizione record senza timestamp (locale 2), per l'intestazione compressa.
  u8(0x42);
  u8(0);
  u8(0);
  u16(20);
  u8(3);
  b.push(0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84);
  const last = o.compressed ? points.length - 1 : points.length;
  for (let i = 0; i < last; i++) {
    const p = points[i];
    u8(0x01);
    u32(fitTs(p[3]), be);
    u32(semi(p[1]), be);
    u32(semi(p[0]), be);
    u32(Math.round((p[2] + 500) * 5), be);
    u16(0xabcd); // campo per sviluppatori
  }
  if (o.compressed) {
    const p = points[points.length - 1];
    u8(0x80 | (2 << 5) | (fitTs(p[3]) & 0x1f));
    u32(semi(p[1]));
    u32(semi(p[0]));
    u16(Math.round((p[2] + 500) * 5));
  }
  // Sessione.
  u8(0x00);
  u32(fitTs(points[0][3]));
  u8(o.sport);
  u8(o.sub ?? 0xff);
  u32(o.distanceM === undefined ? 0xffffffff : Math.round(o.distanceM * 100));
  u16(o.gainM === undefined ? 0xffff : o.gainM);
  u32(o.timerS === undefined ? 0xffffffff : o.timerS * 1000);
  const h = Buffer.alloc(14);
  h.writeUInt8(14, 0);
  h.writeUInt8(0x20, 1);
  h.writeUInt16LE(2132, 2);
  h.writeUInt32LE(b.length, 4);
  h.write('.FIT', 8, 'ascii');
  return new Uint8Array(Buffer.concat([h, Buffer.from(b), Buffer.alloc(2)]));
}

export function makeGpx(points: Pt[], o: { name?: string; type?: string; noTime?: boolean } = {}): string {
  const pts = points
    .map((p) => `<trkpt lat="${p[1].toFixed(7)}" lon="${p[0].toFixed(7)}"><ele>${p[2].toFixed(1)}</ele>${o.noTime ? '' : `<time>${new Date(p[3]).toISOString()}</time>`}</trkpt>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="test" version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><time>${new Date(points[0][3]).toISOString()}</time></metadata>
 <trk>${o.name !== undefined ? `<name>${o.name}</name>` : ''}${o.type ? `<type>${o.type}</type>` : ''}<trkseg>
${pts}
 </trkseg></trk>
</gpx>`;
}

export function makeTcx(points: Pt[], sport = 'Biking'): string {
  const pts = points
    .map(
      (p) =>
        `<Trackpoint><Time>${new Date(p[3]).toISOString()}</Time><Position><LatitudeDegrees>${p[1]}</LatitudeDegrees><LongitudeDegrees>${p[0]}</LongitudeDegrees></Position><AltitudeMeters>${p[2]}</AltitudeMeters></Trackpoint>`,
    )
    .join('');
  // Spazi prima della dichiarazione XML, come segnalato per i TCX dell'archivio Strava.
  return `          <?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="${sport}"><Id>${new Date(points[0][3]).toISOString()}</Id><Lap><Track>${pts}</Track></Lap><Creator><Name>Edge 530</Name></Creator></Activity></Activities></TrainingCenterDatabase>`;
}

/** Salita a zig-zag da Canazei verso il Passo Pordoi: `n` punti ogni `stepS` secondi, con piccolo rumore. */
export function pordoiTrack(startMs: number, n = 200, stepS = 10, seed = 1, shift = 0): Pt[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const lng = 11.773 + shift + t * 0.04 + Math.sin(t * 40) * 0.003 + rnd() * 0.00001;
    const lat = 46.477 + shift * 0.5 + t * 0.012 + rnd() * 0.00001;
    out.push([lng, lat, 1460 + t * 780 + rnd() * 1.5, startMs + i * stepS * 1000]);
  }
  return out;
}

export const STRAVA_CSV_HEADER =
  'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss';

/** Riga di activities.csv: distanza ripetuta (km con virgola delle migliaia, poi metri) come negli esempi di terzi. */
export function csvRow(o: { id: number; date: string; name: string; type: string; file: string; km: number; movingS: number; gainM: number }): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return [o.id, q(o.date), q(o.name), o.type, q('Giro con amici, "bello"\nseconda riga'), o.movingS + 600, o.km.toFixed(2), '', '', 'false', '', '', o.file, '', '', o.movingS + 600, o.movingS, (o.km * 1000).toFixed(1), '', '', o.gainM, o.gainM].join(',');
}

/**
 * Traccia più realistica per misurare lo spazio: un punto al secondo, direzione che vira con continuità (tornanti,
 * curve di sentiero), velocità `speed` m/s e rumore GPS di circa ±2 m.
 */
export function wanderTrack(startMs: number, n: number, seed = 1, speed = 2.5, origin: [number, number] = [11.8, 46.5]): Pt[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const out: Pt[] = [];
  let x = 0;
  let y = 0;
  let z = 1500;
  let heading = rnd() * Math.PI;
  let turn = 0;
  const kx = 111_320 * Math.cos((origin[1] * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    turn = turn * 0.95 + rnd() * 0.02;
    heading += turn;
    x += Math.cos(heading) * speed;
    y += Math.sin(heading) * speed;
    z += Math.sin(i / 300) * 0.4;
    out.push([origin[0] + (x + rnd() * 2) / kx, origin[1] + (y + rnd() * 2) / 111_320, z + rnd() * 3, startMs + i * 1000]);
  }
  return out;
}
