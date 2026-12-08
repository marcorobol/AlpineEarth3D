import { describe, expect, it } from 'vitest';
import { colorizeSlope, padHeights, slopeClassIndex, slopeDegrees, slopeRadius, SLOPE_WINDOW_M, type AdjacentTiles } from '../src/dem/slope';
import { parseSlopeUrl, slopeTilesUrl, SLOPE_MINZOOM, SLOPE_PROTOCOL, TERRAIN_DEM_FACTOR } from '../src/dem/slopeTiles';
import { SLOPE_PALETTES, slopeById } from '../src/config/slopePalettes';
import type { HdDem } from '../src/dem/hdDem';
import { buildStyle, SLOPE_LAYER_ID, SLOPE_SOURCE_ID, TERRAIN_SOURCE_ID } from '../src/map/style';
import { HD_DEM, IMAGERY_SETS } from '../src/config/sources';
import { sourcesFromStyle } from '../src/offline/download';

const n = 12;
const cell = 5; // metri

/** Dossi e valli in due direzioni su una griglia n × n. */
const surface = (i: number, j: number): number => 30 * Math.sin((i * cell) / 20) * Math.cos((j * cell) / 25) + 3 * j * cell;
const tile = (): Float32Array => {
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = surface(i, j);
  return h;
};
/** Piano con gradiente (m/m) dato: pendenza atan(√(gx² + gy²)), uguale in ogni punto. */
const plane = (gx: number, gy: number): Float32Array => {
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = gx * i * cell + gy * j * cell;
  return h;
};
/** Pendenza della tessera `h` con la finestra `radius` (0 = pixel per pixel) e le vicine date. */
const slopeOf = (h: Float32Array, nb: AdjacentTiles = {}, radius = 0): Float32Array => slopeDegrees(padHeights(h, n, nb, radius + 1), n, cell, radius);
const deg = (gx: number, gy: number): number => (Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI;

describe('pendenza di una griglia di quote', () => {
  it('piano inclinato: pendenza esatta in ogni pixel, anche ai bordi senza tessere vicine', () => {
    for (const [gx, gy] of [
      [0, 0],
      [Math.tan((30 * Math.PI) / 180), 0],
      [0, 0.5],
      [0.3, 0.4],
      [-0.2, 0.9],
    ])
      for (const v of slopeOf(plane(gx, gy))) expect(v).toBeCloseTo(deg(gx, gy), 4);
  });

  it('dato assente: il pixel senza quota non ha pendenza; senza lisciatura nemmeno i suoi quattro vicini', () => {
    const h = plane(0.4, 0);
    const c = 6 * n + 6;
    h[c] = NaN;
    const s = slopeOf(h);
    for (const k of [c, c - 1, c + 1, c - n, c + n]) expect(Number.isNaN(s[k])).toBe(true);
    for (const k of [0, c - n - 1, n * n - 1]) expect(s[k]).toBeCloseTo(deg(0.4, 0), 4); // in diagonale e agli angoli
  });

  it.each([0, 2])('al bordo tra due tessere la pendenza è quella di una griglia unica, se le vicine sono disponibili (finestra %i)', (radius) => {
    // `cut(c0, r0)`: la tessera n×n con l'angolo nord-ovest nel pixel (c0, r0) di un'unica superficie.
    const cut = (c0: number, r0: number): Float32Array => {
      const o = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[j * n + i] = surface(c0 + i, r0 + j);
      return o;
    };
    const k = 3; // la tessera di riferimento, spostata di k pixel, ha la giunzione al suo interno
    const seam = n - 1 - k; // in quella di riferimento: ultimo pixel della prima tessera, poi primo della seconda
    // Le otto vicine di una tessera con l'angolo nord-ovest in (c0, r0).
    const around = (c0: number, r0: number): AdjacentTiles => ({
      west: cut(c0 - n, r0),
      east: cut(c0 + n, r0),
      north: cut(c0, r0 - n),
      south: cut(c0, r0 + n),
      northWest: cut(c0 - n, r0 - n),
      northEast: cut(c0 + n, r0 - n),
      southWest: cut(c0 - n, r0 + n),
      southEast: cut(c0 + n, r0 + n),
    });

    // Ovest–est: A (colonne 0…n−1) e B (colonne n…2n−1). Anche la tessera di riferimento ha i dati veri
    // tutt'intorno: altrimenti anche lei, in alto e in basso, stima il bordo da sola.
    const [a, b, c] = [cut(0, 0), cut(n, 0), cut(k, 0)];
    const ref = slopeOf(c, around(k, 0), radius);
    const aWithB = slopeOf(a, around(0, 0), radius);
    const bWithA = slopeOf(b, around(n, 0), radius);
    for (let j = 0; j < n; j++) {
      expect(aWithB[j * n + n - 1]).toBeCloseTo(ref[j * n + seam], 3);
      expect(bWithA[j * n]).toBeCloseTo(ref[j * n + seam + 1], 3);
    }
    // Con la sola vicina di lato mancano le diagonali: al bordo è identica lontano dagli angoli…
    const eastOnly = slopeOf(a, { east: b }, radius);
    for (let j = radius + 1; j < n - radius - 1; j++) expect(eastOnly[j * n + n - 1]).toBeCloseTo(ref[j * n + seam], 3);
    // …e vicina vicino agli angoli, stimata con un piano per estrapolazione.
    for (const j of [0, n - 1]) expect(Math.abs(eastOnly[j * n + n - 1] - ref[j * n + seam])).toBeLessThan(2);
    // Senza vicine il bordo è stimato dalla tessera stessa: vicino, ma non identico.
    const alone = slopeOf(a, {}, radius);
    let worst = 0;
    for (let j = radius + 1; j < n - radius - 1; j++) worst = Math.max(worst, Math.abs(alone[j * n + n - 1] - ref[j * n + seam]));
    expect(worst).toBeGreaterThan(1e-3);
    expect(worst).toBeLessThan(5);

    // Nord–sud: N (righe 0…n−1), S (righe n…2n−1).
    const [north, south, mid] = [cut(0, 0), cut(0, n), cut(0, k)];
    const refNs = slopeOf(mid, around(0, k), radius);
    const nWithS = slopeOf(north, around(0, 0), radius);
    const sWithN = slopeOf(south, around(0, n), radius);
    for (let i = 0; i < n; i++) {
      expect(nWithS[(n - 1) * n + i]).toBeCloseTo(refNs[seam * n + i], 3);
      expect(sWithN[i]).toBeCloseTo(refNs[(seam + 1) * n + i], 3);
    }
  });

  it('senza la vicina il bordo usa la differenza a un lato della tessera stessa', () => {
    const a = tile();
    const s = slopeOf(a);
    for (let j = 1; j < n - 1; j++) {
      const gy = (i: number) => (a[(j + 1) * n + i] - a[(j - 1) * n + i]) / (2 * cell);
      expect(s[j * n + n - 1]).toBeCloseTo(deg((a[j * n + n - 1] - a[j * n + n - 2]) / cell, gy(n - 1)), 4);
      expect(s[j * n]).toBeCloseTo(deg((a[j * n + 1] - a[j * n]) / cell, gy(0)), 4);
    }
  });

  it('della vicina contano solo i pixel del lato adiacente', () => {
    const h = plane(0.5, 0);
    // Vicina est coerente con il piano: la pendenza resta identica su tutta la tessera…
    const east = plane(0.5, 0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) east[j * n + i] += 0.5 * n * cell;
    for (const radius of [0, 3]) for (const v of slopeOf(h, { east }, radius)) expect(v).toBeCloseTo(deg(0.5, 0), 4);
    // …e un suo pixel senza dato, non sul lato adiacente, non ha effetto.
    east[3 * n + 1] = NaN;
    for (const v of slopeOf(h, { east })) expect(v).toBeCloseTo(deg(0.5, 0), 4);
    // Sul lato adiacente sì: solo il pixel di fronte resta senza pendenza.
    east[3 * n] = NaN;
    const s = slopeOf(h, { east });
    expect(Number.isNaN(s[3 * n + n - 1])).toBe(true);
    expect(s[3 * n + n - 2]).toBeCloseTo(deg(0.5, 0), 4);
    expect(s[4 * n + n - 1]).toBeCloseTo(deg(0.5, 0), 4);
  });
});

describe('lisciatura a finestra fissa in metri', () => {
  it('il raggio è zero finché un pixel è largo quanto la finestra, poi la finestra resta di circa 10 m', () => {
    for (const cellM of [0.2, 0.41, 0.5, 0.82, 1, 1.65, 2, 3.3, 5, 6.6, 10, 13, 26, 100]) {
      const r = slopeRadius(cellM);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(r)).toBe(true);
      const windowM = (2 * r + 1) * cellM;
      if (r === 0) expect(windowM).toBe(cellM);
      else {
        expect(windowM).toBeGreaterThanOrEqual(SLOPE_WINDOW_M - cellM - 1e-9);
        expect(windowM).toBeLessThanOrEqual(SLOPE_WINDOW_M + cellM + 1e-9);
      }
    }
    // A zoom 14 (6,6 m) non si liscia; a z15 (3,3 m) la finestra è di 3 px ≈ 10 m, a z18 (0,41 m) di 25 px.
    expect(slopeRadius(6.6)).toBe(0);
    expect(slopeRadius(3.3)).toBe(1);
    expect(slopeRadius(0.41)).toBe(12);
  });

  it('un piano inclinato resta esatto con qualunque finestra, anche ai bordi e agli angoli senza tessere vicine', () => {
    for (const radius of [1, 2, 5]) for (const v of slopeOf(plane(0.3, 0.4), {}, radius)) expect(v).toBeCloseTo(deg(0.3, 0.4), 4);
  });

  it('il rumore pixel per pixel si abbassa, la pendenza media no', () => {
    // Rumore deterministico di ±3 m da pixel a pixel sopra un piano a 30°.
    const noisy = new Float32Array(n * n);
    const gx = Math.tan((30 * Math.PI) / 180);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) noisy[j * n + i] = gx * i * cell + 3 * Math.sin(i * 12.9898 + j * 78.233);
    const interior = (g: Float32Array, band: number): number[] => {
      const out: number[] = [];
      for (let j = band; j < n - band; j++) for (let i = band; i < n - band; i++) out.push(g[j * n + i]);
      return out;
    };
    const stats = (v: number[]): { mean: number; sd: number } => {
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      return { mean, sd: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) };
    };
    const raw = stats(interior(slopeOf(noisy), 1));
    const smooth = stats(interior(slopeOf(noisy, {}, 3), 4));
    expect(raw.sd).toBeGreaterThan(5); // a pixel per pixel la pendenza salta da un masso all'altro
    expect(smooth.sd).toBeLessThan(raw.sd / 4);
    expect(smooth.mean).toBeCloseTo(30, 0);
  });

  it('un buco resta senza pendenza insieme ai pixel adiacenti; più in là la finestra si restringe e la stima resta esatta', () => {
    const hole = (h: Float32Array, r = 2): Float32Array => slopeOf(h, {}, r);
    const h = plane(0.4, 0);
    const c = 6 * n + 6;
    h[c] = NaN;
    const s = hole(h);
    const next = new Set([c, c - 1, c + 1, c - n, c + n]);
    // Come senza lisciatura: il buco e i suoi quattro vicini. Il resto esatto, anche a due pixel dal buco,
    // dove la finestra è ridotta al minimo.
    for (let k = 0; k < n * n; k++) if (next.has(k)) expect(Number.isNaN(s[k])).toBe(true);
    else expect(s[k]).toBeCloseTo(deg(0.4, 0), 4);
    // Un buco largo (righe e colonne 3…8): senza pendenza il buco e chi lo tocca di lato (non in diagonale);
    // il resto esatto.
    for (let j = 3; j < 9; j++) for (let i = 3; i < 9; i++) h[j * n + i] = NaN;
    const big = hole(h);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const ring = i >= 2 && i <= 9 && j >= 2 && j <= 9;
        const corner = (i === 2 || i === 9) && (j === 2 || j === 9);
        if (ring && !corner) expect(Number.isNaN(big[j * n + i])).toBe(true);
        else expect(big[j * n + i]).toBeCloseTo(deg(0.4, 0), 4);
      }
  });
});

describe('colori delle pendenze', () => {
  it('classi chiuse sopra e aperte sotto; senza pendenza il pixel è trasparente', () => {
    const p = slopeById('classica');
    [0, 15, 25, 30, 35, 40, 45, 55].forEach((b, k) => {
      expect(slopeClassIndex(p, b)).toBe(k);
      expect(slopeClassIndex(p, b + 4.99)).toBe(k);
    });
    expect(slopeClassIndex(p, 14.999)).toBe(0);
    expect(slopeClassIndex(p, 90)).toBe(7);
    const rgba = new Uint8ClampedArray(4 * 3);
    colorizeSlope(Float32Array.from([0, 54.9, NaN]), p, rgba);
    expect([...rgba.slice(0, 4)]).toEqual([100, 178, 90, 255]); // #64b25a
    expect([...rgba.slice(4, 8)]).toEqual([161, 42, 147, 255]); // #a12a93
    expect([...rgba.slice(8, 12)]).toEqual([0, 0, 0, 0]);
    // Un riutilizzo dell'array non lascia colori di prima dove ora manca il dato.
    colorizeSlope(Float32Array.from([NaN, NaN, NaN]), p, rgba);
    expect([...rgba]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('ogni classe può lasciar vedere lo strato sottostante', () => {
    const rgba = new Uint8ClampedArray(4 * 2);
    colorizeSlope(Float32Array.from([29, 31]), slopeById('soglie'), rgba);
    expect([...rgba]).toEqual([207, 230, 196, 77, 242, 140, 30, 217]);
  });

  it('ogni colorazione è ben formata: limiti crescenti, ultima classe aperta, colori esadecimali, id unici', () => {
    expect(SLOPE_PALETTES.length).toBeGreaterThanOrEqual(2);
    expect(new Set(SLOPE_PALETTES.map((p) => p.id)).size).toBe(SLOPE_PALETTES.length);
    for (const p of SLOPE_PALETTES) {
      expect(p.classes.length).toBeGreaterThanOrEqual(2);
      p.classes.forEach((c, i) => {
        expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
        if (c.alpha !== undefined) expect(c.alpha).toBeGreaterThan(0);
        if (c.alpha !== undefined) expect(c.alpha).toBeLessThanOrEqual(1);
        if (i < p.classes.length - 1) expect(c.until!).toBeGreaterThan(i ? p.classes[i - 1].until! : 0);
      });
      expect(p.classes.at(-1)!.until).toBeUndefined();
    }
    expect(slopeById('inesistente').id).toBe('soglie');
  });
});

describe('tessere di pendenza per MapLibre', () => {
  const withSlope = (terrain: 'hd' | 'dsm' | 'mapterhorn', visible: boolean, palette: string, extra: Record<string, unknown> = {}) =>
    buildStyle({ terrain, imagerySet: IMAGERY_SETS[0], hillshade: true, labels: true, contours: { url: 'dem-contour://{z}/{x}/{y}', visible: true }, slope: { visible, palette }, ...extra });
  const tileSize = (st: ReturnType<typeof withSlope>, id: string): number => (st.sources[id] as { tileSize: number }).tileSize;

  it("l'URL porta protocollo, tessera e colorazione; senza colorazione vale la prima", () => {
    const url = slopeTilesUrl(SLOPE_PROTOCOL, 'soglie').replace('{z}', '15').replace('{x}', '17455').replace('{y}', '11634');
    expect(url).toBe('hdslope://15/17455/11634?p=soglie');
    expect(parseSlopeUrl(url)).toEqual({ z: 15, x: 17455, y: 11634, palette: 'soglie' });
    expect(parseSlopeUrl(`${SLOPE_PROTOCOL}://13/1/2`).palette).toBe('soglie');
    expect(() => parseSlopeUrl('https://tiles.example/15/1/2')).toThrow();
  });

  it('usa sempre il DTM, anche con il DSM visibile, e segue l’interruttore', () => {
    for (const terrain of ['hd', 'dsm'] as const)
      for (const visible of [true, false]) {
        const st = withSlope(terrain, visible, 'soglie');
        expect(st.sources[SLOPE_SOURCE_ID]).toMatchObject({
          type: 'raster',
          tiles: [`${SLOPE_PROTOCOL}://{z}/{x}/{y}?p=soglie`],
          minzoom: SLOPE_MINZOOM,
          maxzoom: HD_DEM.maxzoom,
        });
        const ids = st.layers.map((l) => l.id);
        const at = ids.indexOf(SLOPE_LAYER_ID);
        const lastImagery = Math.max(...st.layers.filter((l) => l.id.startsWith('img-')).map((l) => ids.indexOf(l.id)));
        expect(at).toBe(lastImagery + 1);
        expect(ids.indexOf('hillshade')).toBe(at + 1); // il rilievo si disegna sui colori
        expect(at).toBeLessThan(ids.indexOf('contour-line'));
        expect(at).toBeLessThan(ids.indexOf('label-anchor'));
        expect(st.layers.find((l) => l.id === SLOPE_LAYER_ID)!.layout?.visibility).toBe(visible ? 'visible' : 'none');
      }
    // Senza l'opzione lo strato c'è, spento, con la colorazione predefinita: accenderlo non ricostruisce lo stile.
    const off = withSlope('hd', false, SLOPE_PALETTES[0].id);
    expect(off.layers.find((l) => l.id === SLOPE_LAYER_ID)!.layout?.visibility).toBe('none');
    expect((off.sources[SLOPE_SOURCE_ID] as { tiles: string[] }).tiles[0]).toContain('?p=classica');
    // Col solo Mapterhorn (nessun DEM HD) non c'è.
    const mapterhorn = withSlope('mapterhorn', true, 'classica');
    expect(mapterhorn.sources[SLOPE_SOURCE_ID]).toBeUndefined();
    expect(mapterhorn.layers.some((l) => l.id === SLOPE_LAYER_ID)).toBe(false);
  });

  it('dichiara alle pendenze le tessere DEM al passo doppio di quello del terreno: è il livello che chiede la mesh', () => {
    for (const highQuality of [false, true]) {
      const st = withSlope('hd', true, 'classica', { highQuality });
      expect(tileSize(st, TERRAIN_SOURCE_ID)).toBe(highQuality ? 128 : 256);
      expect(tileSize(st, SLOPE_SOURCE_ID)).toBe(tileSize(st, TERRAIN_SOURCE_ID) * TERRAIN_DEM_FACTOR);
    }
    expect(TERRAIN_DEM_FACTOR).toBe(2);
  });

  it('stile valido con le pendenze accese, in entrambi i terreni', async () => {
    const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec');
    for (const terrain of ['hd', 'dsm'] as const) expect(validateStyleMin(withSlope(terrain, true, 'classica'))).toEqual([]);
  });

  it('non rientrano nel download offline: si ricalcolano dal terreno, che è già nel piano', async () => {
    const st = withSlope('hd', true, 'classica');
    const env = { hd: (protocol: string) => (protocol === 'hddem' ? { tile: async () => new ArrayBuffer(0) } : undefined) };
    const sources = await sourcesFromStyle(st, env);
    expect(sources.some((s) => s.id === SLOPE_SOURCE_ID)).toBe(false);
    expect(sources.filter((s) => s.kind === 'hd').map((s) => s.template)).toEqual(['hddem']);
  });

  it('con il DSM visibile il download offline include anche il DTM per le pendenze', async () => {
    const st = withSlope('dsm', true, 'soglie');
    const env = { hd: (protocol: string) => ['hddem', 'hddsm'].includes(protocol) ? { tile: async () => new ArrayBuffer(0) } : undefined };
    const sources = await sourcesFromStyle(st, env);
    expect(sources.filter((s) => s.kind === 'hd').map((s) => s.template)).toEqual(expect.arrayContaining(['hddem', 'hddsm']));
  });

  it('le vicine si prendono solo tra le tessere DEM già in cache, sui quattro lati e in diagonale, alle coordinate giuste', async () => {
    const { SlopeTiles } = await import('../src/dem/slopeTiles');
    const cached = new Set(['15/100/99', '15/101/99', '15/101/100', '15/101/101']);
    // DEM finto: `peek` risponde solo per le tessere in cache, `pixelHeights` restituisce le proprie coordinate.
    const fake = {
      peek: (z: number, x: number, y: number) => (cached.has(`${z}/${x}/${y}`) ? Promise.resolve(new ArrayBuffer(1)) : undefined),
      pixelHeights: async (z: number, x: number, y: number) => Float32Array.of(z, x, y),
    };
    const tiles = new SlopeTiles(fake as unknown as HdDem);
    const nb = await tiles['around'](15, 100, 100);
    const show = Object.fromEntries(
      await Promise.all(
        Object.entries(nb).map(async ([k, v]) => [k, v ? [...(await v)] : null]),
      ),
    );
    expect(show).toEqual({
      northWest: null,
      north: [15, 100, 99],
      northEast: [15, 101, 99],
      west: null,
      east: [15, 101, 100],
      southWest: null,
      south: null,
      southEast: [15, 101, 101],
    });
  });
});
