import { describe, expect, it } from 'vitest';
import { parseLinea, parseTrentinoLast, parseTrentinoList, stationLabel } from '../src/stations/data';
import { tileRule } from '../src/sw/policy';

const NOW = Date.parse('2026-12-30T21:00:00Z');
const feature = (operator: string, extra: Record<string, unknown> = {}, date = '2026-12-30T20:20:00.000Z') => ({
  id: operator,
  geometry: { coordinates: [11.3, 46.5, 1800] },
  properties: { name: `Stazione ${operator}`, operator, date, HS: 0.546, HSD_24: -0.002, TA: 269.95, VW: 2, VW_MAX: 5, DW: 270, ...extra },
});

describe('stazioni del file di valanghe.report', () => {
  it('converte le unità e tiene solo i Servizi valanghe e chi dichiara CC BY', () => {
    const list = parseLinea({ features: [feature('LWD Bozen'), feature('ARPAV', { operatorLicense: 'CC BY 4.0' }), feature('Ignoto'), feature('Meteotrentino', { operatorLicense: 'CC BY 4.0' }), feature('LWD Tirol', {}, '2026-12-25T00:00:00.000Z')] }, NOW);
    expect(list.map((s) => s.id)).toEqual(['LWD Bozen', 'ARPAV']);
    expect(list[0]).toMatchObject({ altitude: 1800, provider: 'Servizio Prevenzione Valanghe della Provincia Autonoma di Bolzano' });
    expect(list[0].reading).toMatchObject({ snow: 55, newSnow: 0, temp: -3.2, wind: 7, gust: 18, dir: 270 });
    expect(stationLabel(list[0])).toBe('55 cm');
  });
  it('scarta i valori impossibili dei sensori', () => {
    const [s] = parseLinea({ features: [feature('LWD Tirol', { HS: -7.7, TA: -503, VW: 2 })] }, NOW);
    expect(s.reading!.snow).toBeUndefined();
    expect(s.reading!.temp).toBeUndefined();
    expect(stationLabel(s)).toBe('');
  });
});

describe('Meteotrentino', () => {
  it('tiene le stazioni in funzione', () => {
    const xml = `<ArrayOfPointOfMeasureInfo><pointOfMeasureInfo><code>T1</code><name>Viva</name><elevation>2000</elevation><latitude>46.2</latitude><longitude>11.1</longitude></pointOfMeasureInfo>
      <pointOfMeasureInfo><code>T2</code><name>Chiusa</name><latitude>46</latitude><longitude>11</longitude><enddate>2010-01-01</enddate></pointOfMeasureInfo></ArrayOfPointOfMeasureInfo>`;
    expect(parseTrentinoList(xml)).toEqual([{ id: 'T1', code: 'T1', name: 'Viva', lat: 46.2, lng: 11.1, altitude: 2000, provider: 'Meteotrentino' }]);
  });
  it('prende l’ultima misura, converte il vento e somma le precipitazioni di 24 ore', () => {
    const xml = `<lastData><temperature_list><air_temperature UM="°C"><date>2026-12-30T22:00:00+01</date><value>-0.9</value></air_temperature></temperature_list>
      <precipitation_list><precipitation><date>2026-12-29T10:00:00+01</date><value>9</value></precipitation><precipitation><date>2026-12-30T21:00:00+01</date><value>0.4</value></precipitation></precipitation_list>
      <wind_list><wind10m><date>2026-12-30T22:00:00+01</date><speed_value>4.4</speed_value><windgust>8.5</windgust><direction_value>196</direction_value></wind10m></wind_list>
      <snow_depth_list><snow_depth><date>2026-12-30T22:00:00+01</date><value>66</value></snow_depth></snow_depth_list></lastData>`;
    expect(parseTrentinoLast(xml)).toEqual({ time: '2026-12-30T21:00:00.000Z', temp: -0.9, snow: 66, wind: 16, gust: 31, dir: 196, rain: 0.4 });
    expect(parseTrentinoLast('<lastData/>')).toBeUndefined();
  });
});

describe('uso offline', () => {
  it('le misure non si conservano come tessere', () => {
    expect(tileRule(new URL('https://a.workers.dev/stations'))).toBeNull();
  });
});
