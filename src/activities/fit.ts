/**
 * Decodificatore minimo di file FIT (Garmin FIT SDK, "FIT Protocol"): legge solo i messaggi che servono.
 *
 * - record (20): timestamp 253, position_lat 0 e position_long 1 (sint32 in semicerchi: gradi = v · 180 / 2³¹),
 *   altitude 2 (uint16, scala 5, offset 500) ed enhanced_altitude 78 (uint32, stessa scala e offset);
 * - session (18): start_time 2, total_timer_time 8 (ms), total_distance 9 (cm), total_ascent 22 (m), sport 5, sub_sport 6;
 * - sport (12): sport 0, sub_sport 1 (se manca la sessione).
 * Intestazioni compresse (timestamp come scarto di 5 bit), campi per sviluppatori (saltati), architettura
 * big-endian e file concatenati sono gestiti. CRC non verificato: un file troncato dà i punti letti fin lì.
 */
import { validLngLat, type RawTrack, type TrackPoint } from './track';

/** 1989-12-31T00:00:00Z, origine dei tempi FIT, in secondi Unix. */
export const FIT_EPOCH_S = 631065600;
const SEMI = 180 / 2 ** 31;

interface FieldDef {
  num: number;
  size: number;
  base: number;
}
interface MsgDef {
  global: number;
  little: boolean;
  fields: FieldDef[];
  /** Byte dei campi per sviluppatori, da saltare. */
  devSize: number;
  size: number;
}

/** Valore intero di un campo, o null se non valido (valore "invalid" del tipo base) o di tipo non numerico. */
function readNum(v: DataView, p: number, f: FieldDef, little: boolean): number | null {
  const t = f.base & 0x1f;
  switch (t) {
    case 0: // enum
    case 2: // uint8
    case 0x0a: // uint8z
    case 0x0d: {
      if (f.size !== 1) return null;
      const x = v.getUint8(p);
      return x === 0xff || (t === 0x0a && x === 0) ? null : x;
    }
    case 1: {
      if (f.size !== 1) return null;
      const x = v.getInt8(p);
      return x === 0x7f ? null : x;
    }
    case 3: {
      if (f.size !== 2) return null;
      const x = v.getInt16(p, little);
      return x === 0x7fff ? null : x;
    }
    case 4:
    case 0x0b: {
      if (f.size !== 2) return null;
      const x = v.getUint16(p, little);
      return x === 0xffff || (t === 0x0b && x === 0) ? null : x;
    }
    case 5: {
      if (f.size !== 4) return null;
      const x = v.getInt32(p, little);
      return x === 0x7fffffff ? null : x;
    }
    case 6:
    case 0x0c: {
      if (f.size !== 4) return null;
      const x = v.getUint32(p, little);
      return x === 0xffffffff || (t === 0x0c && x === 0) ? null : x;
    }
    default:
      return null;
  }
}

/** Sport FIT (enum `sport` e `sub_sport` del profilo) → nome dello sport_type di Strava. */
export function fitSportName(sport: number | undefined, sub: number | undefined): string | undefined {
  switch (sport) {
    case 1:
      return sub === 3 ? 'TrailRun' : 'Run';
    case 2:
      return sub === 8 || sub === 9 ? 'MountainBikeRide' : sub === 46 ? 'GravelRide' : sub === 6 ? 'VirtualRide' : 'Ride';
    case 21:
      return sub === 47 ? 'EMountainBikeRide' : 'EBikeRide';
    case 5:
      return 'Swim';
    case 11:
      return 'Walk';
    case 16: // mountaineering
    case 17:
      return 'Hike';
    case 12:
      return 'NordicSki';
    case 13:
      return sub === 37 ? 'BackcountrySki' : 'AlpineSki';
    case 14:
      return 'Snowboard';
    case 15:
      return 'Rowing';
    case 19:
      return 'Canoeing';
    case 30:
      return 'InlineSkate';
    case 31:
      return 'RockClimbing';
    case 32:
      return 'Sail';
    case 33:
      return 'IceSkate';
    case 35:
      return 'Snowshoe';
    case 37:
      return 'StandUpPaddling';
    case 38:
      return 'Surfing';
    case 41:
      return 'Kayaking';
    case 43:
      return 'Windsurf';
    case 44:
      return 'Kitesurf';
    case undefined:
      return undefined;
    default:
      return 'Workout';
  }
}

export function parseFit(buf: Uint8Array): RawTrack {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const points: TrackPoint[] = [];
  let sport: number | undefined;
  let sub: number | undefined;
  let sessionSport: number | undefined;
  let sessionSub: number | undefined;
  const summary: NonNullable<RawTrack['summary']> = {};
  let file = 0;
  while (file + 12 <= buf.length) {
    const headerSize = v.getUint8(file);
    if (String.fromCharCode(buf[file + 8], buf[file + 9], buf[file + 10], buf[file + 11]) !== '.FIT' || headerSize < 12 || file + headerSize > buf.length) {
      if (file === 0) throw new Error('non è un file FIT');
      break;
    }
    const dataSize = v.getUint32(file + 4, true);
    const end = Math.min(buf.length, file + headerSize + dataSize);
    const defs = new Map<number, MsgDef>();
    let lastTs = NaN;
    let p = file + headerSize;
    while (p < end) {
      const h = v.getUint8(p++);
      if ((h & 0xc0) === 0x40) {
        // Messaggio di definizione.
        if (p + 5 > end) break;
        const little = v.getUint8(p + 1) === 0;
        const global = v.getUint16(p + 2, little);
        const n = v.getUint8(p + 4);
        p += 5;
        const fields: FieldDef[] = [];
        let size = 0;
        for (let i = 0; i < n && p + 3 <= end; i++, p += 3) {
          fields.push({ num: v.getUint8(p), size: v.getUint8(p + 1), base: v.getUint8(p + 2) });
          size += v.getUint8(p + 1);
        }
        let devSize = 0;
        if (h & 0x20) {
          const nd = p < end ? v.getUint8(p++) : 0;
          for (let i = 0; i < nd && p + 3 <= end; i++, p += 3) devSize += v.getUint8(p + 1);
        }
        defs.set(h & 0x0f, { global, little, fields, devSize, size: size + devSize });
        continue;
      }
      // Messaggio di dati, normale o con timestamp compresso.
      const compressed = (h & 0x80) !== 0;
      const def = defs.get(compressed ? (h >> 5) & 0x03 : h & 0x0f);
      if (!def || p + def.size > end) break;
      let ts = NaN;
      if (compressed && Number.isFinite(lastTs)) {
        const off = h & 0x1f;
        ts = (lastTs & ~0x1f) + off + (off < (lastTs & 0x1f) ? 0x20 : 0);
        lastTs = ts;
      }
      const vals = new Map<number, number>();
      let q = p;
      for (const f of def.fields) {
        const x = readNum(v, q, f, def.little);
        if (x !== null) vals.set(f.num, x);
        q += f.size;
      }
      p += def.size;
      const t = vals.get(253);
      if (t !== undefined) lastTs = ts = t;
      if (def.global === 20) {
        const lat = vals.get(0);
        const lng = vals.get(1);
        if (lat === undefined || lng === undefined) continue;
        const ll: [number, number] = [lng * SEMI, lat * SEMI];
        if (!validLngLat(ll[0], ll[1])) continue;
        const alt = vals.get(78) ?? vals.get(2);
        points.push([ll[0], ll[1], alt === undefined ? NaN : alt / 5 - 500, Number.isFinite(ts) ? (ts + FIT_EPOCH_S) * 1000 : NaN]);
      } else if (def.global === 18) {
        sessionSport ??= vals.get(5);
        sessionSub ??= vals.get(6);
        const st = vals.get(2);
        if (st !== undefined) summary.startMs ??= (st + FIT_EPOCH_S) * 1000;
        const d = vals.get(9);
        if (d !== undefined) summary.distanceM = (summary.distanceM ?? 0) + d / 100;
        const a = vals.get(22);
        if (a !== undefined) summary.gainM = (summary.gainM ?? 0) + a;
        const tt = vals.get(8);
        if (tt !== undefined) summary.movingS = (summary.movingS ?? 0) + tt / 1000;
      } else if (def.global === 12) {
        sport ??= vals.get(0);
        sub ??= vals.get(1);
      }
    }
    file = end + 2; // CRC del file
  }
  return { points, sport: fitSportName(sessionSport ?? sport, sessionSport !== undefined ? sessionSub : sub), summary };
}
