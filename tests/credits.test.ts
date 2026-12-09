import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS, imageryById, MAPTERHORN, SEARCH } from '../src/config/sources';
import { activeAttributions, shortCredits, type CreditSource } from '../src/map/credits';

const img = (id: string): CreditSource => {
  const s = imageryById(id);
  return { id, type: 'raster', attribution: s.attribution, bounds: s.bounds as CreditSource['bounds'], minzoom: s.minzoom, tileSize: s.tileSize };
};
const recenti = IMAGERY_SETS.find((s) => s.id === 'recenti')!.layers.filter((id) => id !== 's2-recent').map(img).reverse();
const terrain: CreditSource = { id: 'dem-terrain', type: 'raster-dem', attribution: MAPTERHORN.attribution };
const labels: CreditSource = {
  id: 'labels',
  type: 'vector',
  attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
};
const all = [...recenti, terrain, labels];
const short = (bounds: [number, number, number, number], zoom: number) => shortCredits([...activeAttributions(all, { bounds, zoom }), SEARCH.attribution]).map((c) => c.text);

describe('credits of the sources in view', () => {
  it('at the Pordoi, no neighbouring countries; OpenStreetMap and EOX always credited', () => {
    const s = short([11.78, 46.47, 11.84, 46.5], 15);
    expect(s).not.toContain('swisstopo');
    expect(s).not.toContain('IGN');
    expect(s).not.toContain('Bayer. Vermessungsverwaltung');
    expect(s).toContain('AGEA');
    expect(s).toContain('Mapterhorn');
    expect(s).toContain('OpenStreetMap');
    expect(s.some((x) => /^EOxCloudless by EOX \(Copernicus Sentinel 2024\)$/.test(x))).toBe(true);
    // la ricerca è nell'elenco completo, non nella riga breve; le fonti tra parentesi di Mapterhorn non contano
    expect(s.join(' ')).not.toMatch(/Photon|TINITALY/);
  });

  it('at Zermatt swisstopo appears, but only from its minimum zoom', () => {
    expect(short([7.7, 45.98, 7.8, 46.05], 14)).toContain('swisstopo');
    expect(short([7.7, 45.98, 7.8, 46.05], 8)).not.toContain('swisstopo');
  });

  it('OpenStreetMap links to its copyright page; no duplicates', () => {
    const c = shortCredits([labels.attribution!, labels.attribution!]);
    expect(c.filter((x) => x.text === 'OpenStreetMap')).toEqual([{ text: 'OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' }]);
  });
});

describe('composite terrain credit', () => {
  it('cites Bolzano and Trento only where the view touches them', async () => {
    const { splitCredit } = await import('../src/map/credits');
    const dem: CreditSource = { id: 'dem-terrain', type: 'raster-dem', attribution: 'Provincia autonoma di Bolzano – DTM; Provincia Autonoma di Trento – LiDAR; ' + MAPTERHORN.attribution };
    const parts = splitCredit(dem, [
      { test: /Bolzano/, bounds: [10.38, 46.21, 12.48, 47.1] },
      { test: /Trento/, bounds: [10.4, 45.6, 12, 46.6] },
    ]);
    const at = (bounds: [number, number, number, number]) => shortCredits(activeAttributions(parts, { bounds, zoom: 14 })).map((c) => c.text);
    expect(at([7.7, 45.98, 7.8, 46.05])).toEqual(['Mapterhorn']);
    expect(at([11.78, 46.47, 11.84, 46.5])).toEqual(['Prov. Bolzano', 'PAT Trento', 'Mapterhorn']);
  });

  it('ski touring sources: only the site name in the short line', () => {
    const c = shortCredits([
      '<a href="https://www.camptocamp.org">Camptocamp.org</a> e autori, itinerari di scialpinismo (<a href="x">CC BY-SA 3.0, ODbL</a>)',
      'Uscite: <a href="https://www.camptocamp.org">Camptocamp.org</a> e autori (CC BY-NC-ND)',
      '<a href="https://skitour.fr">skitour.fr</a> e autori, topo di scialpinismo (<a href="x">CC BY-SA 4.0</a>, tracce semplificate)',
    ]).map((x) => x.text);
    expect(c).toEqual(['Camptocamp.org', 'skitour.fr']);
  });

  it('dated Sentinel-2 and EOxCloudless together: one name', () => {
    const c = shortCredits([
      'Contains modified <a href="https://dataspace.copernicus.eu">Copernicus Data Space</a> Sentinel-2 data',
      '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)',
    ]).map((x) => x.text);
    expect(c).toEqual(['EOxCloudless by EOX (2024) e Copernicus Sentinel-2']);
  });
});
