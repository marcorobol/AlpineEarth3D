import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImagerySource } from '../src/config/sources';
import { CascadeTiles, cascadeUrl, descendantGrid, GRID, opacityGrid, parseCascadeUrl } from '../src/map/cascade';
import { cascadeAbove } from '../src/map/style';
import { fuseInOrder } from '../src/dem/grid';
import { expandTemplate } from '../src/offline/tiles';
import { ESRI_WORLD_ID } from '../src/config/sources';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);

const src = (id: string, extra: Partial<ImagerySource> = {}): ImagerySource =>
  ({ id, label: id, tiles: [`https://${id}.test/{z}/{x}/{y}`], tileSize: 256, maxzoom: 19, attribution: '', ...extra }) as ImagerySource;

/** fetch finto: risponde JPEG (opaca) o 404 per host; registra gli URL chiesti. */
function fakeFetch(opaque: Set<string>, delayMs = 0) {
  const calls: string[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (delayMs) await new Promise((r, j) => {
      const t = setTimeout(r, delayMs);
      init?.signal?.addEventListener('abort', () => (clearTimeout(t), j(new DOMException('Aborted', 'AbortError'))));
    });
    return opaque.has(new URL(url).host.split('.')[0]) ? new Response(JPEG, { status: 200 }) : new Response(null, { status: 404 });
  }) as typeof fetch;
  return { fn, calls };
}

const tiles = (list: ImagerySource[]) => new CascadeTiles((id) => list.find((s) => s.id === id));

describe('cascade URL', () => {
  it('round-trips id, tile and sources above', () => {
    const u = expandTemplate(cascadeUrl('s2cloudless-2024', ['bz-2023', 'agea-2023']), 14, 8700, 5800);
    expect(parseCascadeUrl(u)).toEqual({ id: 's2cloudless-2024', z: 14, x: 8700, y: 5800, above: ['bz-2023', 'agea-2023'] });
    expect(parseCascadeUrl(expandTemplate(cascadeUrl('bz-2023', []), 3, 4, 5))).toEqual({ id: 'bz-2023', z: 3, x: 4, y: 5, above: [] });
  });
});

describe('opacity grids', () => {
  it('marks a cell transparent if any of its pixels is', () => {
    const w = 32;
    const rgba = new Uint8ClampedArray(w * w * 4).fill(255);
    rgba[(5 * w + 3) * 4 + 3] = 0; // pixel (3, 5) → cella (1, 2) con celle da 2 px
    const g = opacityGrid(rgba, w, w);
    expect(g.reduce((a, b) => a + b, 0)).toBe(GRID * GRID - 1);
    expect(g[2 * GRID + 1]).toBe(0);
  });

  it('maps an ancestor grid onto a descendant tile', () => {
    const g = new Uint8Array(GRID * GRID).fill(1);
    g[0] = 0; // angolo in alto a sinistra dell'antenata
    const nw = descendantGrid(g, 1, 0, 0);
    expect(nw[0]).toBe(0);
    expect(nw[1]).toBe(0); // la cella 0 dell'antenata copre 2×2 celle della figlia
    expect(nw[GRID + 1]).toBe(0);
    expect(nw[2]).toBe(1);
    expect(descendantGrid(g, 1, 1, 0).every((v) => v === 1)).toBe(true);
    expect(descendantGrid(g, 6, 0, 0).every((v) => v === 0)).toBe(true); // tutta dentro la cella trasparente
  });
});

describe('CascadeTiles', () => {
  const top = src('top');
  const low = src('low', { maxzoom: 15 });

  it('skips the lower tile where the source above is opaque, without requesting it', async () => {
    const f = fakeFetch(new Set(['top', 'low']));
    const t = tiles([top, low]);
    expect(await t.resolve({ id: 'low', z: 14, x: 1, y: 2, above: ['top'] }, { fetchFn: f.fn })).toBeNull();
    // Controllo dell'antenata 4 livelli sopra, poi la tessera.
    expect(f.calls).toEqual(['https://top.test/10/0/0', 'https://top.test/14/1/2']);
    // La fonte sopra, chiesta poi dalla mappa, arriva dalla cache.
    expect(await t.resolve({ id: 'top', z: 14, x: 1, y: 2, above: [] }, { fetchFn: f.fn })).not.toBeNull();
    expect(f.calls).toHaveLength(2);
    expect(t.skipped).toBe(1);
  });

  it('remembers which source drew each tile (for the credits)', async () => {
    const f = fakeFetch(new Set(['top', 'low']));
    const t = tiles([top, low]);
    expect(t.drew('low', 14, 1, 2)).toBeUndefined();
    await t.resolve({ id: 'low', z: 14, x: 1, y: 2, above: ['top'] }, { fetchFn: f.fn });
    await t.resolve({ id: 'top', z: 14, x: 1, y: 2, above: [] }, { fetchFn: f.fn });
    expect(t.drew('low', 14, 1, 2)).toBe(false);
    expect(t.drew('top', 14, 1, 2)).toBe(true);
  });

  it('requests the lower tile where the source above has nothing (404)', async () => {
    const f = fakeFetch(new Set(['low']));
    const data = await tiles([top, low]).resolve({ id: 'low', z: 14, x: 1, y: 2, above: ['top'] }, { fetchFn: f.fn });
    expect(data?.byteLength).toBe(JPEG.length);
    // L'antenata della fonte sopra è vuota: la sua tessera non si chiede.
    expect(f.calls).toEqual(['https://top.test/10/0/0', 'https://low.test/10/0/0', 'https://low.test/14/1/2']);
  });

  it('ignores sources above outside their zoom range or bounds; reads the ancestor beyond maxzoom', async () => {
    const f = fakeFetch(new Set(['low', 'esri', 'coarse']));
    const esri = src('esri', { minzoom: 12 });
    const far = src('far', { bounds: [100, 10, 101, 11] });
    const coarse = src('coarse', { maxzoom: 13 });
    const t = tiles([esri, far, coarse, low]);
    expect(await t.resolve({ id: 'low', z: 11, x: 1, y: 2, above: ['esri', 'far'] }, { fetchFn: f.fn })).not.toBeNull();
    expect(f.calls).toEqual(['https://low.test/7/0/0', 'https://low.test/11/1/2']);
    f.calls.length = 0;
    expect(await t.resolve({ id: 'low', z: 15, x: 5, y: 9, above: ['coarse'] }, { fetchFn: f.fn })).toBeNull();
    expect(f.calls).toEqual(['https://coarse.test/9/0/0', 'https://coarse.test/13/1/2']);
  });

  it('stops at the first source above that covers the tile', async () => {
    const f = fakeFetch(new Set(['a', 'b']));
    const t = tiles([src('a'), src('b'), low]);
    expect(await t.resolve({ id: 'low', z: 14, x: 0, y: 0, above: ['a', 'b'] }, { fetchFn: f.fn })).toBeNull();
    expect(f.calls).toEqual(['https://a.test/10/0/0', 'https://a.test/14/0/0']);
  });

  it('one empty ancestor (404) stops the requests for the whole area', async () => {
    const f = fakeFetch(new Set(['low']));
    const t = tiles([src('fr'), low]);
    // Come IGN Francia a Zermatt: nel riquadro, fuori dal paese.
    for (let x = 0; x < 16; x++) expect(await t.resolve({ id: 'fr', z: 15, x, y: 3, above: [] }, { fetchFn: f.fn })).toBeNull();
    expect(f.calls).toEqual(['https://fr.test/11/0/0']);
    // Sotto, la fonte successiva non chiede più la tessera di sopra.
    f.calls.length = 0;
    expect(await t.resolve({ id: 'low', z: 15, x: 2, y: 3, above: ['fr'] }, { fetchFn: f.fn })).not.toBeNull();
    expect(f.calls).toEqual(['https://low.test/11/0/0', 'https://low.test/15/2/3']);
  });

  it('does not probe below the source minzoom', async () => {
    const f = fakeFetch(new Set());
    const ign = src('ign', { minzoom: 13 });
    const t = tiles([ign]);
    expect(await t.knownEmpty(ign, 15, 4, 4, { fetchFn: f.fn })).toBe(true);
    expect(f.calls).toEqual(['https://ign.test/13/1/1']);
    expect(await t.knownEmpty(ign, 13, 0, 0, { fetchFn: f.fn })).toBe(false);
    expect(f.calls).toHaveLength(1);
  });

  it('never probes PAT tiles (heuristic white mask)', async () => {
    const f = fakeFetch(new Set());
    const pat = src('tn', { tiles: ['patmask:///proxy/pat-wms/x?BBOX={bbox-epsg-3857}'] });
    expect(await tiles([pat]).knownEmpty(pat, 15, 0, 0, { fetchFn: f.fn })).toBe(false);
    expect(f.calls).toEqual([]);
  });

  it('a shared tile is aborted only when every waiter aborts', async () => {
    const f = fakeFetch(new Set(['top']), 30);
    const t = tiles([top]);
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = t.record(top, 10, 0, 0, { signal: c1.signal, fetchFn: f.fn });
    const p2 = t.record(top, 10, 0, 0, { signal: c2.signal, fetchFn: f.fn });
    c1.abort();
    await expect(p1).rejects.toThrow();
    expect((await p2).data).not.toBeNull();
    expect(f.calls).toHaveLength(1);
  });
});

describe('cascadeAbove', () => {
  it('lists the visible sources drawn above, top first', () => {
    const recenti = ['s2cloudless-2024', ESRI_WORLD_ID, 'agea-2024', 'agea-2023', 'bz-2023', 'ch-swissimage'];
    const above = cascadeAbove(recenti, 's2cloudless-2024');
    expect(above[0]).toBe('bz-2023');
    expect(above).toContain('agea-2023');
    expect(above).not.toContain('s2cloudless-2024');
    expect(above).not.toContain('bz-2020');
    expect(cascadeAbove(recenti, 'bz-2023')).toEqual([]);
    expect(cascadeAbove(['s2cloudless-2024', 'tn-2015'], 's2cloudless-2024')).toEqual(['tn-2015']);
  });
});

describe('fuseInOrder (DEM)', () => {
  it('stops reading layers once every sample has a height', async () => {
    const read: string[] = [];
    const layers = ['tn', 'bz', 'mapterhorn'];
    const data: Record<string, Float32Array | null> = {
      tn: new Float32Array([1, NaN, 3, NaN]),
      bz: new Float32Array([9, 2, 9, 4]),
      mapterhorn: new Float32Array([7, 7, 7, 7]),
    };
    const r = await fuseInOrder(layers, async (l) => (read.push(l), data[l]), 4);
    expect([...r.elev]).toEqual([1, 2, 3, 4]);
    expect([...r.src]).toEqual([0, 1, 0, 1]);
    expect(read).toEqual(['tn', 'bz']);
  });

  it('reads every layer where none covers and leaves gaps as NaN', async () => {
    const r = await fuseInOrder([null, new Float32Array([NaN, 5])], async (l) => l, 2);
    expect(r.read).toBe(2);
    expect(Number.isNaN(r.elev[0])).toBe(true);
    expect(r.src[0]).toBe(255);
    expect(r.elev[1]).toBe(5);
  });
});

describe('AGEA order', () => {
  it('draws 2023 (Trentino-Alto Adige) above 2024, so the 2024 tile is not requested there', () => {
    expect(cascadeAbove(['agea-2024', 'agea-2023'], 'agea-2024')).toEqual(['agea-2023']);
  });
});

describe('parent fallback (Esri)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** fetch finto: JPEG fino al livello `top`, 404 oltre. */
  function levels(top: number) {
    const calls: string[] = [];
    const fn = (async (input: RequestInfo | URL) => {
      const u = String(input);
      calls.push(u);
      const z = Number(/\.test\/(\d+)\//.exec(u)![1]);
      return z <= top ? new Response(JPEG, { status: 200 }) : new Response(null, { status: 404 });
    }) as typeof fetch;
    return { fn, calls };
  }

  it('shows the nearest ancestor where the deepest level is missing, and siblings skip the 404', async () => {
    const drawn: number[][] = [];
    vi.stubGlobal('createImageBitmap', async () => ({ width: 256, height: 256, close() {} }));
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        width = 256;
        height = 256;
        getContext() {
          return { imageSmoothingQuality: '', drawImage: (...a: unknown[]) => drawn.push((a.slice(1) as number[]).slice(0, 4)) };
        }
        async convertToBlob() {
          return new Blob([JPEG]);
        }
      },
    );
    const esri = src('esri', { minzoom: 12, parentFallback: 3 });
    const f = levels(18);
    const t = tiles([esri]);
    const data = await t.resolve({ id: 'esri', z: 19, x: 3, y: 2, above: [] }, { fetchFn: f.fn });
    expect(data).not.toBeNull();
    expect(f.calls).toEqual(['https://esri.test/15/0/0', 'https://esri.test/19/3/2', 'https://esri.test/18/1/1']);
    expect(drawn[0]).toEqual([128, 0, 128, 128]); // quarto in alto a destra della z18
    // Il fratello non chiede la sua z19: va subito alla z18 già in cache.
    f.calls.length = 0;
    expect(await t.resolve({ id: 'esri', z: 19, x: 2, y: 2, above: [] }, { fetchFn: f.fn })).not.toBeNull();
    expect(f.calls).toEqual([]);
    // Così la fonte sotto (Sentinel-2) resta coperta.
    expect(await t.coveredAbove({ id: 's2', z: 19, x: 3, y: 3, above: ['esri'] }, { fetchFn: f.fn })).toBe(true);
  });

  it('climbs at most parentFallback levels, never below minzoom', async () => {
    const esri = src('esri', { minzoom: 12, parentFallback: 2 });
    const f = levels(10);
    expect(await tiles([esri]).record(esri, 19, 0, 0, { fetchFn: f.fn })).toMatchObject({ data: null, empty: true });
    expect(f.calls).toEqual(['https://esri.test/19/0/0', 'https://esri.test/18/0/0', 'https://esri.test/17/0/0']);
    const g = levels(10);
    await tiles([esri]).record(esri, 13, 0, 0, { fetchFn: g.fn });
    expect(g.calls).toEqual(['https://esri.test/13/0/0', 'https://esri.test/12/0/0']);
  });
});
