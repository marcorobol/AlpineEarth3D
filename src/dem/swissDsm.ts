import { fromArrayBuffer, Pool } from 'geotiff';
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
/** Prime tessere: sotto questo livello una tessera tocca troppi chilometri quadrati (130 KB l'uno) e si resta sul terreno nudo. */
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

/** Passo della griglia tenuta in memoria per zoom: una tessera z14–15 ha pixel da 3–6 m, non servono 0,5 m (16 MB a km²). */
export const tierFor = (z: number): 1 | 2 | 4 => (z >= 18 ? 1 : z >= 16 ? 2 : 4);

/** Riduce di un fattore `f` (media dei valori validi, NaN se nessuno): 2000² → 1000² o 500². */
export function downsample(g: Grid, f: number): Grid {
  if (f === 1) return g;
  const w = Math.floor(g.width / f);
  const h = Math.floor(g.height / f);
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let sum = 0;
      let k = 0;
      for (let dy = 0; dy < f; dy++)
        for (let dx = 0; dx < f; dx++) {
          const v = g.data[(j * f + dy) * g.width + i * f + dx];
          if (Number.isFinite(v) && v !== g.nodata && v > -1000 && v < 9000) {
            sum += v;
            k++;
          }
        }
      data[j * w + i] = k ? sum / k : NaN;
    }
  return { ...g, data, width: w, height: h, resX: g.resX * f, resY: g.resY * f, nodata: null };
}

/** Lettura del TIFF fuori dal thread principale (decompressione LZW di 4 milioni di campioni per km²). */
let pool: Pool | undefined;
async function decode(buf: ArrayBuffer): Promise<Grid> {
  pool ??= new Pool(2);
  const img = await (await fromArrayBuffer(buf)).getImage();
  const r = (await img.readRasters({ interleave: true, pool })) as unknown as ArrayLike<number>;
  const [ox, oy] = img.getOrigin();
  const [rx, ry] = img.getResolution();
  return { data: r instanceof Float32Array ? r : Float32Array.from(r), width: img.getWidth(), height: img.getHeight(), originX: ox, originY: oy, resX: rx, resY: Math.abs(ry), nodata: img.getGDALNoData() };
}

/**
 * DSM della Svizzera (edifici, alberi): swissSURFACE3D Raster a 0,5 m, COG da 1 km² in EPSG:2056 letti per intero
 * (~130 KB) solo dove serve a una tessera. L'indice (anno e indirizzo di ogni km²) viene dal catalogo STAC di
 * swisstopo con una richiesta per riquadro. Nessun download preventivo, nessuna cache su disco.
 */
export function swissDsmLayer(onError?: (id: string, err: unknown) => void): DemLayer {
  const id = 'ch-dsm-05';
  const gate = new Semaphore(4);
  const index = new Map<string, Promise<string | null>>(); // `E-N` → URL
  /** File compressi (~130 KB): rivederli non costa rete. */
  const files = new LruCache<string, Promise<ArrayBuffer>>(250);
  /** Griglie decodificate per passo (0,5 / 1 / 2 m): 6 × 16 MB, 30 × 4 MB, 120 × 1 MB al massimo. */
  const grids = {
    1: new LruCache<string, Promise<Grid | null>>(6),
    2: new LruCache<string, Promise<Grid | null>>(30),
    4: new LruCache<string, Promise<Grid | null>>(120),
  };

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

  function file(key: string, href: string): Promise<ArrayBuffer> {
    let p = files.get(key);
    if (!p) {
      p = gate.run(async () => {
        const res = await fetch(href);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      });
      p.catch(() => files.delete(key));
      files.set(key, p);
    }
    return p;
  }

  function grid(key: string, href: string, tier: 1 | 2 | 4): Promise<Grid | null> {
    const cache = grids[tier];
    let p = cache.get(key);
    if (!p) {
      p = file(key, href)
        // `decode` stacca il buffer (worker): se ne passa una copia
        .then((buf) => decode(buf.slice(0)))
        .then((g) => downsample(g, tier))
        .catch((err) => {
          cache.delete(key);
          onError?.(id, err);
          return null;
        });
      cache.set(key, p);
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
        const loaded = new Map<string, Grid>();
        await Promise.all(
          [...found].map(async ([k, href]) => {
            const g = href ? await grid(k, href, tierFor(z)) : null;
            if (g) loaded.set(k, g);
          }),
        );
        if (!loaded.size) return null;
        const proj = utmLattice(b, n, 16, m3857ToLv95);
        const out = new Float32Array(n * n).fill(NaN);
        let valid = 0;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const [e, nn] = proj(i, j);
            const g = loaded.get(`${Math.floor(e / 1000)}-${Math.floor(nn / 1000)}`);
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
