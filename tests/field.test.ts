import { describe, expect, it } from 'vitest';
import { cellsFor, cellWindow, decodeField, encodeField, fieldPath, FIELD_WEATHER, groupsOf, joinGroups, requestsFor, mergePatches, type Window } from '../src/weather/field';

const values = (w: Window, at: (x: number, y: number) => number): number[] => {
  const out: number[] = [];
  for (let y = w.y0; y < w.y1; y++) for (let x = w.x0; x < w.x1; x++) out.push(at(x, y));
  return out;
};

describe('riquadri del Worker', () => {
  it('accetta solo i riquadri della griglia', () => {
    expect(cellWindow('4-8')).toEqual({ x0: 320, x1: 400, y0: 600, y1: 675, step: 1 });
    expect(cellWindow('9-10')).toEqual({ x0: 720, x1: 761, y0: 750, y1: 761, step: 1 });
    expect(cellWindow('alpi10')?.step).toBe(4);
    for (const id of ['10-0', '0-11', '99-99', 'x', '1-']) expect(cellWindow(id)).toBeNull();
  });

  it('copre la vista, o passa al livello rado', () => {
    expect(cellsFor([11.2, 46.4, 11.5, 46.7])).toEqual(['4-8']);
    expect(cellsFor([10.5, 45.5, 11.5, 46])).toEqual(['3-7', '4-7', '3-8', '4-8']);
    expect(cellsFor([5, 43, 16, 49])).toEqual(['alpi10']);
    // Oltre la zona del livello rado: dai file.
    expect(cellsFor([5, 41, 16, 49])).toEqual([]);
    expect(groupsOf('alpi10')).toHaveLength(9);
    expect(groupsOf('4-8')).toHaveLength(3);
    // I numeri del tempo sono quelli di sempre, il vento in fondo.
    expect(requestsFor('4-8', FIELD_WEATHER)).toEqual([0, 1]);
    expect(requestsFor('4-8', ['wind_speed_10m', 'wind_direction_10m'])).toEqual([2]);
    expect(requestsFor('alpi10', ['wind_speed_10m', 'wind_direction_10m'])).toEqual([6, 7]);
  });

  it('andata e ritorno, anche con dati mancanti e con il passo', () => {
    const w = { x0: 320, x1: 330, y0: 600, y1: 609, step: 4 };
    const patch = decodeField(encodeField(w, new Map([['precipitation', values(w, (x) => (x === 320 ? NaN : 1.3))], ['snowfall_height', values(w, (x, y) => x + y)]])).buffer);
    expect([patch.nx, patch.ny]).toEqual([3, 3]);
    expect(patch.values.get('precipitation')![0]).toBeNaN();
    expect(patch.values.get('precipitation')![1]).toBeCloseTo(1.3);
    expect(patch.values.get('snowfall_height')![4]).toBe(324 + 604);
  });

  it('riunisce le variabili delle due richieste', () => {
    const w = cellWindow('4-8')!;
    const parts = ['precipitation', 'cloud_cover'].map((name) => decodeField(encodeField(w, new Map([[name, values(w, () => 1)]])).buffer));
    expect([...joinGroups(parts).values.keys()]).toEqual(['precipitation', 'cloud_cover']);
  });

  it('unisce i riquadri vicini in una griglia', () => {
    const at = (x: number, y: number): number => (y - 600) * 100 + x - 320;
    const parts = [cellWindow('4-8')!, cellWindow('5-8')!].map((w) => decodeField(encodeField(w, new Map([['cloud_cover', values(w, at)]])).buffer));
    const all = mergePatches(parts);
    expect([all.nx, all.ny]).toEqual([160, 75]);
    expect(all.values.get('cloud_cover')![2 * 160 + 90]).toBe(at(410, 602));
  });

  it('solo per i file di ICON 2I', () => {
    const file = 'https://openmeteo.s3.amazonaws.com/data_spatial/italia_meteo_arpae_icon_2i/2026/12/31/1200Z/2027-01-01T0000.om';
    expect(fieldPath(file, '4-8', 1)).toBe('/field/italia_meteo_arpae_icon_2i/2026/12/31/1200Z/2027-01-01T0000/4-8/1');
    expect(fieldPath(file.replace('italia_meteo_arpae_icon_2i', 'ecmwf_ifs'), '4-8', 0)).toBeNull();
  });
});
