import { fromUrl, Pool, type GeoTIFF } from 'geotiff';
import { boxIntersects, type DemLayer } from './layers';
import { sampleBilinear, type Grid } from './grid';
import { LruCache, Semaphore } from '../lib/async';
import { utmLattice } from '../lib/lattice';
import { m3857ToLngLat, type Bbox } from '../lib/mercator';
import { m3857ToLv95 } from '../lib/proj';

const STAC_ITEMS = 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swisssurface3d-raster/items';
/** Svizzera (bbox del catalogo STAC): [W, S, E, N]. */
export const SWISS_BOUNDS: [number, number, number, number] = [5.95, 45.72, 10.5, 47.82];
export const SWISS_DSM_ATTRIBUTION =
  '<a href="https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster" target="_blank" rel="noopener">© swisstopo – swissSURFACE3D Raster 0,5 m</a> (OGD)';
/**
 * Sotto z14 si resta sul terreno nudo: i COG di swisstopo pesano ~16 MB a km² (float32, LZW quasi inutile) e anche la
 * panoramica a 2 m costa ~1 MB a km². Con la soglia a 14 una vista a zoom 15 ha edifici e alberi ovunque, anche in
 * lontananza (con 15 solo in primo piano). Misurato il 2026-12-30 a Interlaken su schermo da telefono: zoom 14 dall'alto
 * 23 MB, zoom 15 8 MB dall'alto e 17 MB inclinato, zoom 16 6 MB.
 */
const MIN_ZOOM = 14;

interface StacItem {
  id: string;
  assets: Record<string, { href: string; type?: string; 'eo:gsd'?: number }>;
}

/** Tessera del catalogo più recente per ciascun chilometro quadrato: `E-N` (km di LV95) → URL del COG a 0,5 m. */
export function newestByCell(items: StacItem[]): Map<string, string> {
  const best = new Map<string, { year: number; href: string }>();
  for (const it of items) {
    const m = /_(\d{4})_(\d{4})-(\d{4})$/.exec(it.id);
    const asset = Object.values(it.assets).find((a) => (a.type ?? '').includes('geotiff') && a['eo:gsd'] === 0.5);
    if (!m || !asset) continue;
    const key = `${m[2]}-${m[3]}`;
    const year = Number(m[1]);
    if (!best.has(key) || best.get(key)!.year < year) best.set(key, { year, href: asset.href });
  }
  return new Map([...best].map(([k, v]) => [k, v.href]));
}

/** Chilometri quadrati (indici LV95 in km) toccati da un riquadro Web Mercator, con un margine di 3 m. */
export function lv95Cells(b: Bbox, n: number): { e0: number; e1: number; n0: number; n1: number } {
  const proj = utmLattice(b, n, 16, m3857ToLv95);
  const c = [proj(-0.5, -0.5), proj(n - 0.5, -0.5), proj(-0.5, n - 0.5), proj(n - 0.5, n - 0.5)];
  const es = c.map((p) => p[0]);
  const ns = c.map((p) => p[1]);
  return {
    e0: Math.floor((Math.min(...es) - 3) / 1000),
    e1: Math.floor((Math.max(...es) + 3) / 1000),
    n0: Math.floor((Math.min(...ns) - 3) / 1000),
    n1: Math.floor((Math.max(...ns) + 3) / 1000),
  };
}

/**
 * Livello del COG (0 = 0,5 m, 1 = 1 m, 2 = 2 m) per zoom: il passo più grossolano che non perde dettaglio visibile
 * (pixel di tessera a 46°: z16 1,7 m, z17 0,8 m, z18 0,4 m).
 */
export const overviewFor = (z: number): 0 | 1 | 2 => (z >= 18 ? 0 : z >= 17 ? 1 : 2);

/** Blocchi del COG (512 × 512) letti a richiesta con richieste Range: si scarica solo ciò che la tessera tocca. */
const BLOCK = 512;

let pool: Pool | undefined;

/** Parametri di un livello del COG (origine, passo, dimensioni): servono a scegliere i blocchi. */
interface Level {
  idx: number;
  ox: number;
  oy: number;
  rx: number;
  ry: number;
  w: number;
  h: number;
}

/**
 * DSM della Svizzera (edifici, alberi): swissSURFACE3D Raster a 0,5 m, COG da 1 km² in EPSG:2056 con panoramiche a 1 e
 * 2 m. L'indice (anno e indirizzo di ogni km²) viene dal catalogo STAC di swisstopo, una richiesta per riquadro. Di ogni
 * file si leggono (Range) solo i blocchi da 512 px che la tessera tocca, nel livello adatto allo zoom: ~1 MB per blocco
 * (float32), niente download dell'intero file (16 MB), nessuna cache su disco.
 */
export function swissDsmLayer(onError?: (id: string, err: unknown) => void): DemLayer {
  const id = 'ch-dsm-05';
  const gate = new Semaphore(4);
  const index = new Map<string, Promise<string | null>>(); // `E-N` → URL

  /** Un'unica richiesta STAC per i chilometri non ancora noti nel riquadro. */
  function hrefs(b: Bbox, c: ReturnType<typeof lv95Cells>): Promise<Map<string, string | null>> {
    const keys: string[] = [];
    for (let e = c.e0; e <= c.e1; e++) for (let nn = c.n0; nn <= c.n1; nn++) keys.push(`${e}-${nn}`);
    const unknown = keys.filter((k) => !index.has(k));
    if (unknown.length) {
      const [w, s] = m3857ToLngLat(b.minX, b.minY);
      const [e, n] = m3857ToLngLat(b.maxX, b.maxY);
      const q = gate.run(async () => {
        const res = await fetch(`${STAC_ITEMS}?bbox=${(w - 0.001).toFixed(5)},${(s - 0.001).toFixed(5)},${(e + 0.001).toFixed(5)},${(n + 0.001).toFixed(5)}&limit=100`);
        if (!res.ok) throw new Error(`STAC HTTP ${res.status}`);
        return newestByCell(((await res.json()) as { features: StacItem[] }).features);
      });
      for (const k of unknown)
        index.set(
          k,
          q.then((m) => m.get(k) ?? null),
        );
      for (const k of unknown) index.get(k)!.catch(() => index.delete(k));
    }
    return Promise.all(keys.map(async (k) => [k, await index.get(k)!] as const)).then((a) => new Map(a));
  }

  /** Intestazione del COG (IFD, 64 KB): una per km², con i livelli. */
  const tiffs = new LruCache<string, Promise<{ tiff: GeoTIFF; levels: Level[] } | null>>(80);
  function open(key: string, href: string): Promise<{ tiff: GeoTIFF; levels: Level[] } | null> {
    let p = tiffs.get(key);
    if (!p) {
      p = gate
        .run(async () => {
          const tiff = await fromUrl(href, { allowFullFile: false });
          const n = await tiff.getImageCount();
          const levels: Level[] = [];
          // Le panoramiche non hanno i tag geografici (getOrigin lancia): origine e passo si ricavano dal livello 0.
          const base = await tiff.getImage(0);
          const [ox, oy] = base.getOrigin();
          const [rx, ry] = base.getResolution();
          for (let i = 0; i < n; i++) {
            const img = i === 0 ? base : await tiff.getImage(i);
            const k = base.getWidth() / img.getWidth();
            levels.push({ idx: i, ox, oy, rx: rx * k, ry: Math.abs(ry) * k, w: img.getWidth(), h: img.getHeight() });
          }
          return { tiff, levels };
        })
        .catch((err) => {
          tiffs.delete(key);
          onError?.(id, err);
          return null;
        });
      tiffs.set(key, p);
    }
    return p;
  }

  /** Blocchi decodificati (≤ 1 MB l'uno): `E-N|livello|bx,by`. */
  const blocks = new LruCache<string, Promise<Grid | null>>(60);
  function block(key: string, f: { tiff: GeoTIFF; levels: Level[] }, lv: Level, bx: number, by: number): Promise<Grid | null> {
    const k = `${key}|${lv.idx}|${bx},${by}`;
    let p = blocks.get(k);
    if (!p) {
      p = gate
        .run(async () => {
          pool ??= new Pool(2);
          const img = await f.tiff.getImage(lv.idx);
          const x0 = bx * BLOCK;
          const y0 = by * BLOCK;
          const x1 = Math.min(x0 + BLOCK, lv.w);
          const y1 = Math.min(y0 + BLOCK, lv.h);
          const r = (await img.readRasters({ window: [x0, y0, x1, y1], interleave: true, pool })) as unknown as ArrayLike<number>;
          const grid: Grid = {
            data: r instanceof Float32Array ? r : Float32Array.from(r),
            width: x1 - x0,
            height: y1 - y0,
            originX: lv.ox + x0 * lv.rx,
            originY: lv.oy - y0 * lv.ry,
            resX: lv.rx,
            resY: lv.ry,
            nodata: img.getGDALNoData(),
          };
          return grid;
        })
        .catch((err) => {
          blocks.delete(k);
          onError?.(id, err);
          return null;
        });
      blocks.set(k, p);
    }
    return p;
  }

  return {
    id,
    label: 'DSM Svizzera swissSURFACE3D 0,5 m',
    resolutionM: 0.5,
    minZoom: MIN_ZOOM,
    bounds: SWISS_BOUNDS,
    async sampleBox(b, n, z) {
      if (z < MIN_ZOOM || !boxIntersects(b, SWISS_BOUNDS)) return null;
      try {
        const c = lv95Cells(b, n);
        const found = await hrefs(b, c);
        const files = new Map<string, { tiff: GeoTIFF; levels: Level[] }>();
        await Promise.all(
          [...found].map(async ([k, href]) => {
            const f = href ? await open(k, href) : null;
            if (f) files.set(k, f);
          }),
        );
        if (!files.size) return null;
        const proj = utmLattice(b, n, 16, m3857ToLv95);
        // Livello di ogni file e blocchi toccati dai centri pixel della tessera.
        const want = overviewFor(z);
        const levelOf = (f: { levels: Level[] }): Level => f.levels[Math.min(want, f.levels.length - 1)];
        const needed = new Map<string, { k: string; f: { tiff: GeoTIFF; levels: Level[] }; lv: Level; bx: number; by: number }>();
        const cellOf = (e: number, nn: number): string => `${Math.floor(e / 1000)}-${Math.floor(nn / 1000)}`;
        const blockOf = (lv: Level, e: number, nn: number): [number, number] => [Math.floor((e - lv.ox) / lv.rx / BLOCK), Math.floor((lv.oy - nn) / lv.ry / BLOCK)];
        const step = 4; // abbastanza fitto da non perdere un blocco toccato solo di striscio
        for (let j = 0; j < n + step; j += step)
          for (let i = 0; i < n + step; i += step) {
            const [e, nn] = proj(Math.min(i, n - 1), Math.min(j, n - 1));
            const k = cellOf(e, nn);
            const f = files.get(k);
            if (!f) continue;
            const lv = levelOf(f);
            const [bx, by] = blockOf(lv, e, nn);
            needed.set(`${k}|${bx},${by}`, { k, f, lv, bx, by });
          }
        const grids = new Map<string, Grid>();
        await Promise.all(
          [...needed].map(async ([key, v]) => {
            const g = await block(v.k, v.f, v.lv, v.bx, v.by);
            if (g) grids.set(key, g);
          }),
        );
        if (!grids.size) return null;
        const out = new Float32Array(n * n).fill(NaN);
        let valid = 0;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const [e, nn] = proj(i, j);
            const k = cellOf(e, nn);
            const f = files.get(k);
            if (!f) continue;
            const lv = levelOf(f);
            const [bx, by] = blockOf(lv, e, nn);
            const g = grids.get(`${k}|${bx},${by}`);
            if (!g) continue;
            const v = sampleBilinear(g, e, nn);
            out[j * n + i] = v;
            if (Number.isFinite(v)) valid++;
          }
        return valid ? out : null;
      } catch (err) {
        onError?.(id, err);
        return null;
      }
    },
  };
}
