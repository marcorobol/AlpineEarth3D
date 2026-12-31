import { describe, expect, it } from 'vitest';
import { HD_DEM, IMAGERY, IMAGERY_SETS, MAPTERHORN, imageryById } from '../src/config/sources';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { buildStyle, HILLSHADE_LAYER_ID, HILLSHADE_SOURCE_ID, HQ_MESH_FACTOR, imageryLayerId, SLOPE_LAYER_ID, TERRAIN_SOURCE_ID, trailStack } from '../src/map/style';
import { LABEL_LAYER_IDS } from '../src/map/labels';
import { CONTOUR_LAYER_IDS, CONTOUR_THRESHOLDS } from '../src/map/contours';
import { TERRAIN_DEM_FACTOR } from '../src/dem/slopeTiles';

const set = IMAGERY_SETS.find((s) => s.id === 'recenti')!;
const style = (terrain: 'hd' | 'dsm' | 'mapterhorn') => buildStyle({ terrain, imagerySet: set, hillshade: true });

describe('buildStyle', () => {
  it('draws the terrain at true scale (no vertical exaggeration)', () => {
    expect(style('hd').terrain).toEqual({ source: 'dem-terrain', exaggeration: 1 });
    expect(style('mapterhorn').terrain?.exaggeration).toBe(1);
  });

  it('HD terrain uses the fused protocol with 256 px Terrarium tiles up to z18', () => {
    expect(style('hd').sources['dem-terrain']).toMatchObject({
      type: 'raster-dem', tiles: ['hddem://{z}/{x}/{y}'], tileSize: 256, maxzoom: HD_DEM.maxzoom, encoding: 'terrarium',
    });
  });

  it('DSM terrain uses its own protocol; both HD modes credit the DSM (the toggle only swaps the tiles)', () => {
    const dem = style('dsm').sources['dem-terrain'] as { tiles: string[]; attribution: string };
    expect(dem.tiles).toEqual(['hddsm://{z}/{x}/{y}']);
    expect(dem.attribution).toContain('DSM 0,5 m');
    const hd = style('hd').sources['dem-terrain'] as { tiles: string[]; attribution: string };
    expect(hd.tiles).toEqual(['hddem://{z}/{x}/{y}']);
    expect(hd.attribution).toBe(dem.attribution);
    expect(style('dsm').terrain?.exaggeration).toBe(1);
  });

  it('passes the MapLibre style-spec validation in every mode, with and without labels', () => {
    for (const terrain of ['hd', 'dsm', 'mapterhorn'] as const)
      for (const labels of [true, false])
        expect(validateStyleMin(buildStyle({ terrain, imagerySet: set, hillshade: true, labels }))).toEqual([]);
  });

  it('topographic map with the trail archive: valid style, grade labels and slope shading present', () => {
    const relief = IMAGERY_SETS.find((x) => x.id === 'rilievo')!;
    const st = buildStyle({ terrain: 'hd', imagerySet: relief, hillshade: true, labels: true, trails: true, osmTrailsUrl: 'https://w.example/dem/osm-trails.pmtiles' });
    expect(validateStyleMin(st)).toEqual([]);
    const ids = st.layers.map((l) => l.id);
    for (const id of ['osm-trail-sac', 'topo-slope', 'hut-dot', 'road-track-casing']) expect(ids).toContain(id);
    expect(st.layers.find((l) => l.id === 'topo-slope')?.layout?.visibility).toBe('visible');
  });

  it('strati fissi a bassa risoluzione: sotto le foto, visibili solo con lo sfondo Sentinel-2', () => {
    for (const set of IMAGERY_SETS) {
      const st = buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true, labels: true });
      expect(validateStyleMin(st)).toEqual([]);
      const ids = st.layers.map((l) => l.id);
      const vis = (id: string) => st.layers.find((l) => l.id === id)?.layout?.visibility;
      const expected = set.layers.includes('s2cloudless-2024') ? 'visible' : 'none';
      expect(vis('base-world')).toBe(expected);
      expect(vis('base-lowres')).toBe(expected);
      expect(ids.indexOf('base-world')).toBeLessThan(ids.indexOf('base-lowres'));
      expect(ids.indexOf('base-lowres')).toBeLessThan(ids.indexOf('img-s2cloudless-2024'));
    }
  });

  it('contours: valid style, below the labels, following the toggle, never closer than 20 m', () => {
    const url = 'dem-contour://{z}/{x}/{y}?thresholds=x';
    for (const visible of [true, false]) {
      const st = buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true, labels: true, contours: { url, visible } });
      expect(validateStyleMin(st)).toEqual([]);
      const ids = st.layers.map((l) => l.id);
      for (const id of CONTOUR_LAYER_IDS) {
        expect(ids.indexOf(id)).toBeLessThan(ids.indexOf('label-anchor'));
        expect(st.layers.find((l) => l.id === id)?.layout?.visibility).toBe(visible ? 'visible' : 'none');
      }
    }
    expect(buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true }).sources.contours).toBeUndefined();
    for (const [minor, major] of Object.values(CONTOUR_THRESHOLDS)) {
      expect(minor).toBeGreaterThanOrEqual(20);
      expect(major % minor).toBe(0);
    }
  });

  it('labels are drawn on top of imagery and hillshade, and follow the toggle', () => {
    const on = buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true, labels: true });
    const ids = on.layers.map((l) => l.id);
    expect(ids.slice(-LABEL_LAYER_IDS.length)).toEqual([...LABEL_LAYER_IDS]);
    expect(ids.indexOf(HILLSHADE_LAYER_ID)).toBeLessThan(ids.indexOf(LABEL_LAYER_IDS[0]));
    expect(on.glyphs).toMatch(/^https:/);
    const vis = (labels: boolean) =>
      buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true, labels }).layers.filter((l) => (LABEL_LAYER_IDS as readonly string[]).includes(l.id)).map((l) => l.layout?.visibility);
    expect(new Set(vis(true))).toEqual(new Set(['visible']));
    expect(new Set(vis(false))).toEqual(new Set(['none']));
    // L'ancora resta visibile anche a etichette spente: serve al titolo della località.
    const anchor = buildStyle({ terrain: 'hd', imagerySet: set, hillshade: true, labels: false }).layers.find((l) => l.id === 'label-anchor');
    expect(anchor?.layout?.visibility).not.toBe('none');
  });

  it('Mapterhorn terrain keeps the measured maxzoom 15 and 512 px tiles', () => {
    expect(style('mapterhorn').sources['dem-terrain']).toMatchObject({ type: 'raster-dem', tileSize: 512, maxzoom: MAPTERHORN.maxzoom });
  });

  it('draws Sentinel-2 below Trentino, Trentino below Alto Adige, slope above all imagery, hillshade above the slope', () => {
    const ids = style('hd').layers.map((l) => l.id);
    const s2 = ids.indexOf(imageryLayerId('s2cloudless-2024'));
    const tn = ids.indexOf(imageryLayerId('tn-2015'));
    for (const bz of IMAGERY.filter((s) => s.id.startsWith('bz-'))) expect(ids.indexOf(imageryLayerId(bz.id))).toBeGreaterThan(tn);
    expect(s2).toBeLessThan(tn);
    const lastImagery = Math.max(...IMAGERY.map((x) => ids.indexOf(imageryLayerId(x.id))));
    // L'ombreggiatura dà il rilievo ai colori delle pendenze: sta sopra.
    expect(ids.indexOf(SLOPE_LAYER_ID)).toBe(lastImagery + 1);
    expect(ids.indexOf(HILLSHADE_LAYER_ID)).toBe(lastImagery + 2);
  });

  it('neighbouring countries: Bavaria below Switzerland below AGEA/Austria/France; white no-data masked', () => {
    const ids = style('hd').layers.map((l) => l.id);
    const at = (id: string) => ids.indexOf(imageryLayerId(id));
    expect(at('s2cloudless-2024')).toBeLessThan(at('de-by-dop'));
    expect(at('de-by-dop')).toBeLessThan(at('ch-swissimage'));
    for (const id of ['agea-2023', 'agea-2024', 'at-basemap', 'fr-ign']) expect(at(id)).toBeGreaterThan(at('ch-swissimage'));
    // AGEA sopra Trentino 2015: meno dettaglio (circa 40 cm a z18 contro 20 cm) ma colori più vivaci.
    for (const id of ['agea-2023', 'agea-2024']) expect(at(id)).toBeGreaterThan(at('tn-2015'));
    // Il bianco di "nessun dato" lo toglie la cascata (src/map/cascade.ts) per le fonti whiteNoData.
    for (const id of ['ch-swissimage', 'de-by-dop', 'at-basemap', 'fr-ign']) expect(imageryById(id).whiteNoData).toBe(true);
    expect(style('hd').sources['fr-ign']).toMatchObject({ minzoom: 13 });
  });

  it('only the layers of the chosen set are visible', () => {
    const vis = (id: string) => style('hd').layers.find((l) => l.id === imageryLayerId(id))?.layout;
    expect(vis('bz-2023')).toMatchObject({ visibility: 'visible' });
    expect(vis('bz-2020')).toMatchObject({ visibility: 'none' });
  });
});

describe('source catalogue', () => {
  it('every source has attribution, https license URL and a verification date', () => {
    for (const s of [MAPTERHORN, ...IMAGERY]) {
      expect(s.attribution.length).toBeGreaterThan(0);
      expect(s.licenseUrl).toMatch(/^https:\/\//);
      expect(s.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('unique ids; tile URLs are https or the local PAT proxy', () => {
    const ids = IMAGERY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of IMAGERY) for (const t of s.tiles) expect(t).toMatch(/^(https:\/\/|patmask:\/\/\/proxy\/|\/fvg\/wms)/);
  });

  it('every set references existing sources and ends with its primary source', () => {
    for (const s of IMAGERY_SETS) {
      for (const id of s.layers) expect(() => imageryById(id)).not.toThrow();
      if (s.layers.length) expect(s.layers.at(-1)).toBe(s.primary); // "Solo rilievo" non ha foto
    }
  });

  it('seasons are claimed only when documented: no winter or spring source yet', () => {
    expect(IMAGERY.some((s) => s.season === 'inverno' || s.season === 'primavera')).toBe(false);
    expect(imageryById('bz-2015').season).toBe('estate-autunno');
  });
});

describe('high quality on request', () => {
  const size = (hq: boolean, id: string) => (buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: true, highQuality: hq }).sources[id] as { tileSize: number }).tileSize;
  it('denser terrain mesh only when asked, terrain and hillshade on the same level', () => {
    for (const id of [TERRAIN_SOURCE_ID, HILLSHADE_SOURCE_ID]) expect(size(true, id) * HQ_MESH_FACTOR).toBe(size(false, id));
    expect(validateStyleMin(buildStyle({ terrain: 'dsm', imagerySet: IMAGERY_SETS[0], hillshade: true, highQuality: true }))).toEqual([]);
  });
  it('the hillshade asks for the tiles the terrain mesh uses: declared at twice the step (TERRAIN_DEM_FACTOR)', () => {
    for (const hq of [false, true]) expect(size(hq, HILLSHADE_SOURCE_ID)).toBe(size(hq, TERRAIN_SOURCE_ID) * TERRAIN_DEM_FACTOR);
    expect(size(false, HILLSHADE_SOURCE_ID)).toBe(512);
    expect(size(true, HILLSHADE_SOURCE_ID)).toBe(256);
  });
});

describe('roads and trails', () => {
  it('valid style, layers below the labels, visibility follows the switch', async () => {
    const { TRAIL_LAYER_IDS } = await import('../src/map/trails');
    for (const trails of [true, false]) {
      const st = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails });
      expect(validateStyleMin(st)).toEqual([]);
      const ids = st.layers.map((l) => l.id);
      for (const id of TRAIL_LAYER_IDS) {
        expect(ids.indexOf(id)).toBeLessThan(ids.indexOf(LABEL_LAYER_IDS[0]));
        expect((st.layers.find((l) => l.id === id)!.layout as { visibility: string }).visibility).toBe(trails ? 'visible' : 'none');
      }
    }
  });

  it('OSM trail archive: own source and layers; OpenFreeMap trails excluded inside the archive areas', async () => {
    const { TRAIL_LAYER_IDS } = await import('../src/map/trails');
    const { osmTrailLayers, OSM_TRAILS_SOURCE_ID } = await import('../src/map/osmTrails');
    const OSM_TRAIL_LAYER_IDS = osmTrailLayers(true).map((l) => l.id);
    const st = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, osmTrailsUrl: 'https://w.example/dem/osm-trails.pmtiles' });
    expect(validateStyleMin(st)).toEqual([]);
    expect(st.sources[OSM_TRAILS_SOURCE_ID]).toMatchObject({ type: 'vector', url: 'pmtiles://https://w.example/dem/osm-trails.pmtiles' });
    const ids = st.layers.map((l) => l.id);
    for (const id of OSM_TRAIL_LAYER_IDS) expect(ids.indexOf(id)).toBeLessThan(ids.indexOf(LABEL_LAYER_IDS[0]));
    const filter = (id: string) => JSON.stringify((st.layers.find((l) => l.id === id) as { filter?: unknown }).filter);
    for (const id of ['trail-path', 'trail-ref']) expect(filter(id)).toContain('"within"');
    // Strade e impianti restano OpenFreeMap ovunque.
    for (const id of ['road-major', 'road-track', 'road-aerialway']) expect(filter(id)).not.toContain('"within"');
    expect(TRAIL_LAYER_IDS.length).toBeGreaterThan(0);
    // Senza archivio nessun filtro sul confine.
    const plain = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, trails: true });
    expect(plain.sources[OSM_TRAILS_SOURCE_ID]).toBeUndefined();
    expect(JSON.stringify(plain.layers)).not.toContain('"within"');
  });

  it('mountain bike: MTB layers, no hiking numbers, valid with and without archive', async () => {
    const { osmTrailLayers } = await import('../src/map/osmTrails');
    for (const osmTrailsUrl of ['https://w.example/dem/osm-trails.pmtiles', undefined]) {
      const st = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, osmTrailsUrl, sport: 'mtb' });
      expect(validateStyleMin(st)).toEqual([]);
      const ids = st.layers.map((l) => l.id);
      expect(ids).not.toContain('trail-ref');
      expect(ids).not.toContain('osm-trail-ref');
      expect(ids).toContain('trail-path');
      if (osmTrailsUrl) for (const l of osmTrailLayers(true, 'mtb')) expect(ids.indexOf(l.id)).toBeLessThan(ids.indexOf(LABEL_LAYER_IDS[0]));
    }
  });

  it('roads have their own toggle, independent of the trail map', async () => {
    const { ROAD_LAYER_IDS } = await import('../src/map/trails');
    const o = { terrain: 'hd' as const, imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, osmTrailsUrl: 'https://w.example/dem/osm-trails.pmtiles' };
    const vis = (st: ReturnType<typeof buildStyle>, id: string) => (st.layers.find((l) => l.id === id)?.layout as { visibility?: string }).visibility;
    const roadsOnly = buildStyle({ ...o, trails: false, roads: true });
    const trailsOnly = buildStyle({ ...o, trails: true, roads: false });
    for (const st of [roadsOnly, trailsOnly]) expect(validateStyleMin(st)).toEqual([]);
    for (const id of ROAD_LAYER_IDS) {
      expect(vis(roadsOnly, id)).toBe('visible');
      expect(vis(trailsOnly, id)).toBe('none');
    }
    for (const id of ['trail-path', 'road-track', 'road-aerialway', 'osm-trail']) {
      expect(vis(roadsOnly, id)).toBe('none');
      expect(vis(trailsOnly, id)).toBe('visible');
    }
  });

  it('ski touring: skitour layers from the piste layer, valid with and without archive', async () => {
    const { osmPisteLayers, osmSkiRouteLayers } = await import('../src/map/osmTrails');
    const { featureFilter } = await import('@maplibre/maplibre-gl-style-spec');
    for (const osmTrailsUrl of ['https://w.example/dem/osm-trails.pmtiles', undefined]) {
      const st = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, osmTrailsUrl, ski: true });
      expect(validateStyleMin(st)).toEqual([]);
      const ids = st.layers.map((l) => l.id);
      // Scialpinismo sopra la mappa dei sentieri scelta (qui escursionismo), piste e itinerari solo con l'archivio.
      expect(ids.includes('osm-trail-ref')).toBe(Boolean(osmTrailsUrl));
      expect(ids.includes('osm-skitour')).toBe(Boolean(osmTrailsUrl));
      const off = buildStyle({ terrain: 'hd', imagerySet: IMAGERY_SETS[0], hillshade: false, labels: true, trails: true, osmTrailsUrl });
      expect(off.layers.some((l) => l.id.startsWith('osm-skitour'))).toBe(false);
    }
    // Le piste non dipendono dallo scialpinismo: sulle foto seguono le strade, sulla cartina ci sono sempre.
    const relief = IMAGERY_SETS.find((s) => s.id === 'rilievo')!;
    const piste = (imagerySet: (typeof IMAGERY_SETS)[number], roads: boolean) => {
      const layer = buildStyle({ terrain: 'hd', imagerySet, hillshade: false, labels: true, roads, osmTrailsUrl: 'https://w.example/dem/osm-trails.pmtiles' }).layers.find((l) => l.id === 'osm-piste-downhill');
      return layer && 'layout' in layer ? layer.layout?.visibility : undefined;
    };
    expect([piste(IMAGERY_SETS[0], false), piste(IMAGERY_SETS[0], true), piste(relief, false)]).toEqual(['none', 'visible', 'visible']);
    const tour = osmSkiRouteLayers(true).find((l) => l.id === 'osm-skitour');
    const downhill = osmPisteLayers(true).find((l) => l.id === 'osm-piste-downhill');
    expect(tour && 'source-layer' in tour && tour['source-layer']).toBe('piste');
    const match = (l: typeof tour, type: string) => featureFilter((l as unknown as { filter: never }).filter, 'layers[0].filter').filter({ zoom: 13 } as never, { type: 2, properties: { type } } as never);
    expect(match(tour, 'skitour')).toBe(true);
    expect(match(tour, 'nordic;hike;skitour')).toBe(true);
    expect(match(tour, 'downhill')).toBe(false);
    expect(match(downhill, 'downhill')).toBe(true);
    expect(match(downhill, 'downhill;skitour')).toBe(false);
  });
});

describe('sentieri e strade', () => {
  it('i sentieri stanno sotto le strade asfaltate e sopra le forestali', () => {
    for (const osm of [true, false]) {
      const ids = trailStack(true, 'hiking', osm).map((l) => l.id);
      expect(ids.indexOf('trail-path')).toBeGreaterThan(ids.indexOf('road-track'));
      expect(ids.indexOf('trail-path')).toBeLessThan(ids.indexOf('road-minor-casing'));
      if (osm) expect(ids.indexOf('osm-trail')).toBeLessThan(ids.indexOf('road-minor-casing'));
    }
  });
});
