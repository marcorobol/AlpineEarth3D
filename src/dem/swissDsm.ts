import { decodeGeoTiff, boxIntersects, type DemLayer } from './layers';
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

/**
 * DSM della Svizzera (edifici, alberi): swissSURFACE3D Raster a 0,5 m, COG da 1 km² in EPSG:2056 letti per intero
 * (~130 KB) solo dove serve a una tessera. L'indice (anno e indirizzo di ogni km²) viene dal catalogo STAC di
 * swisstopo con una richiesta per riquadro. Nessun download preventivo, nessuna cache su disco.
 */
export function swissDsmLayer(onError?: (id: string, err: unknown) => void): DemLayer {
  const id = 'ch-dsm-05';
  const gate = new Semaphore(4);
  const index = new Map<string, Promise<string | null>>(); // `E-N` → URL
  const grids = new LruCache<string, Promise<Grid | null>>(8); // 8 × 16 MB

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

  function grid(key: string, href: string): Promise<Grid | null> {
    let p = grids.get(key);
    if (!p) {
      p = gate
        .run(async () => {
          const res = await fetch(href);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return decodeGeoTiff(await res.arrayBuffer());
        })
        .catch((err) => {
          grids.delete(key);
          onError?.(id, err);
          return null;
        });
      grids.set(key, p);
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
            const g = href ? await grid(k, href) : null;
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
