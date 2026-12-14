import { fromArrayBuffer } from 'geotiff';
import { sampleBilinear, type Grid } from './grid';
import { HALF, m3857ToLngLat, tileBounds3857, type Bbox } from '../lib/mercator';
import { utmLattice } from '../lib/lattice';
import { m3857ToUtm, type UtmCrs } from '../lib/proj';
import { decodeTerrarium } from '../lib/terrarium';
import { LruCache, Semaphore } from '../lib/async';

/** Strato altimetrico campionabile su tessere Web Mercator. */
export interface DemLayer {
  id: string;
  label: string;
  /** Passo nativo dichiarato/verificato del dato (m). */
  resolutionM: number;
  minZoom: number;
  /** [W, S, E, N] in gradi. */
  bounds: [number, number, number, number];
  /**
   * Quote n×n ai centri dei pixel del riquadro `box` (EPSG:3857), NaN dove manca il dato,
   * o null se lo strato non contribuisce. `z` = livello di dettaglio richiesto (passo ≈ tessera z).
   * Un riquadro diverso da una tessera serve a CesiumJS, che vuole campioni sui bordi.
   */
  sampleBox(box: Bbox, n: number, z: number): Promise<Float32Array | null>;
}

/** Quote ai centri dei pixel della tessera XYZ (z, x, y) di n×n pixel. */
export const sampleTile = (l: DemLayer, z: number, x: number, y: number, n: number): Promise<Float32Array | null> =>
  l.sampleBox(tileBounds3857(z, x, y), n, z);

export function boxIntersects(t: Bbox, b: [number, number, number, number]): boolean {
  const [w, s] = m3857ToLngLat(t.minX, t.minY);
  const [e, nn] = m3857ToLngLat(t.maxX, t.maxY);
  return w < b[2] && e > b[0] && s < b[3] && nn > b[1];
}

export const tileIntersects = (z: number, x: number, y: number, b: [number, number, number, number]): boolean =>
  boxIntersects(tileBounds3857(z, x, y), b);

export async function decodeGeoTiff(buf: ArrayBuffer): Promise<Grid> {
  const tiff = await fromArrayBuffer(buf);
  const img = await tiff.getImage();
  const rasters = (await img.readRasters({ interleave: true })) as unknown as ArrayLike<number>;
  const [ox, oy] = img.getOrigin();
  const [rx, ry] = img.getResolution();
  return {
    data: rasters instanceof Float32Array ? rasters : Float32Array.from(rasters),
    width: img.getWidth(),
    height: img.getHeight(),
    originX: ox,
    originY: oy,
    resX: rx,
    resY: Math.abs(ry),
    nodata: img.getGDALNoData(),
  };
}

/**
 * URL GetCoverage WCS 2.0.1 (GeoServer). Il sottoinsieme usa gli assi del CRS (E, N),
 * il ridimensionamento gli assi della griglia (i, j): con E/N GeoServer risponde
 * 404 "Scale Axis Undefined" (verificato 2026-12-05).
 */
export function buildWcsUrl(
  endpoint: string,
  coverageId: string,
  w: { minE: number; maxE: number; minN: number; maxN: number },
  scaleSize: [number, number] | null,
): string {
  return (
    `${endpoint}?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${coverageId}` +
    `&format=image/tiff&geotiff:compression=Deflate` +
    `&subset=E(${w.minE.toFixed(2)},${w.maxE.toFixed(2)})&subset=N(${w.minN.toFixed(2)},${w.maxN.toFixed(2)})` +
    // Senza interpolazione esplicita GeoServer ricampiona al più vicino: aliasing a strisce
    // nell'ombreggiatura (misurato: rugosità −43% con 'linear'; 'average' non supportato).
    (scaleSize
      ? `&scaleSize=i(${scaleSize[0]}),j(${scaleSize[1]})&interpolation=http://www.opengis.net/def/interpolation/OGC/1/linear`
      : '')
  );
}

/**
 * URL GetCoverage WCS 1.0.0 (Kartverket, `wcs.geonorge.no`): riquadro nel CRS, dimensioni in pixel
 * sempre esplicite, GeoTIFF float32. Verificato 2026-12-07: 2.0/1.1 GeoTIFF rifiutati
 * ("does not support the coverage data type"), INTERPOLATION=bilinear accettato.
 */
export function buildWcs10Url(
  endpoint: string,
  coverage: string,
  crs: UtmCrs,
  w: { minE: number; maxE: number; minN: number; maxN: number },
  size: [number, number],
): string {
  return (
    `${endpoint}?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=${coverage}&CRS=${crs}` +
    `&BBOX=${w.minE.toFixed(2)},${w.minN.toFixed(2)},${w.maxE.toFixed(2)},${w.maxN.toFixed(2)}` +
    `&WIDTH=${size[0]}&HEIGHT=${size[1]}&FORMAT=GeoTIFF&INTERPOLATION=bilinear`
  );
}

export interface WcsLayerOptions {
  id: string;
  label: string;
  endpoint: string;
  coverageId: string;
  /** CRS nativo (predefinito EPSG:25832) e versione del protocollo (predefinita 2.0.1 GeoServer). */
  crs?: UtmCrs;
  wcsVersion?: '2.0.1' | '1.0.0';
  /** Il servizio non dichiara NoData e usa 0 per i buchi (Kartverket): 0 = dato assente. */
  zeroIsNoData?: boolean;
  resolutionM: number;
  minZoom: number;
  bounds: [number, number, number, number];
  semaphore: Semaphore;
  onError?: (layerId: string, err: unknown) => void;
}

/**
 * Strato da WCS 2.0 GeoServer nel CRS nativo EPSG:25832: richiede la finestra UTM che
 * contiene la tessera (+ margine), al passo minimo utile per lo zoom, e ricampiona in locale.
 * Richiedere direttamente EPSG:3857 al server produce bordi NoData (verificato 2026-12-05).
 */
export function wcsLayer(o: WcsLayerOptions): DemLayer {
  return {
    id: o.id,
    label: o.label,
    resolutionM: o.resolutionM,
    minZoom: o.minZoom,
    bounds: o.bounds,
    async sampleBox(b, n, z) {
      if (z < o.minZoom || !boxIntersects(b, o.bounds)) return null;
      const crs = o.crs ?? 'EPSG:25832';
      const proj = utmLattice(b, n, 16, m3857ToUtm(crs));
      const corners = [proj(-0.5, -0.5), proj(n - 0.5, -0.5), proj(-0.5, n - 0.5), proj(n - 0.5, n - 0.5)];
      const [, latC] = m3857ToLngLat((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
      const step = Math.max(o.resolutionM, ((b.maxX - b.minX) / n) * Math.cos((latC * Math.PI) / 180));
      const margin = 3 * step;
      const minE = Math.min(...corners.map((c) => c[0])) - margin;
      const maxE = Math.max(...corners.map((c) => c[0])) + margin;
      const minN = Math.min(...corners.map((c) => c[1])) - margin;
      const maxN = Math.max(...corners.map((c) => c[1])) + margin;
      const w = Math.max(2, Math.ceil((maxE - minE) / step));
      const h = Math.max(2, Math.ceil((maxN - minN) / step));
      const win = { minE, maxE, minN, maxN };
      const url =
        o.wcsVersion === '1.0.0'
          ? buildWcs10Url(o.endpoint, o.coverageId, crs, win, [w, h])
          : buildWcsUrl(o.endpoint, o.coverageId, win, step > o.resolutionM * 1.01 ? [w, h] : null);
      try {
        const once = async (): Promise<ArrayBuffer> => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const type = res.headers.get('content-type') ?? '';
          if (!type.includes('tiff')) throw new Error(`risposta non GeoTIFF (${type})`);
          return res.arrayBuffer();
        };
        // Un secondo tentativo: Kartverket risponde a volte con una pagina d'errore ArcGIS (misurato).
        const buf = await o.semaphore.run(() => once().catch(() => once()));
        const grid = await decodeGeoTiff(buf);
        if (o.zeroIsNoData && grid.nodata === null) grid.nodata = 0;
        const out = new Float32Array(n * n);
        let valid = 0;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const [e, nn] = proj(i, j);
            const v = sampleBilinear(grid, e, nn);
            out[j * n + i] = v;
            if (Number.isFinite(v)) valid++;
          }
        return valid ? out : null;
      } catch (err) {
        o.onError?.(o.id, err);
        return null;
      }
    },
  };
}

export interface XyzTerrariumOptions {
  id: string;
  label: string;
  url: string; // {z}/{x}/{y}
  tileSize: number;
  maxzoom: number;
  resolutionM: number;
  bounds?: [number, number, number, number];
  minZoom?: number;
  /** Indice delle tessere esistenti: evita richieste (e 404) dove non ci sono dati. */
  hasTile?: (z: number, x: number, y: number) => boolean;
  /**
   * Se una tessera risponde 404 risale ai genitori (fino a z − N): Mapterhorn ferma lo zoom
   * massimo dove le sorgenti sono meno dettagliate (verificato 2026-12-06: lago di Garda,
   * z15 → 404, z14 presente). Senza risalita il terreno scendeva a 0 m vicino alla camera.
   */
  parentFallback?: number;
  /** Lettura alternativa della tessera (es. archivio PMTiles): null = assente. Sostituisce `url`. */
  getTile?: (z: number, x: number, y: number) => Promise<Blob | null>;
  onError?: (layerId: string, err: unknown) => void;
}

/** Scarica una tessera XYZ da URL; null se il server risponde 404. */
async function fetchTile(url: string, z: number, x: number, y: number): Promise<Blob | null> {
  const res = await fetch(url.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

/** Strato da tessere Terrarium XYZ (es. Mapterhorn); oltre maxzoom ricampiona dal genitore. */
export function xyzTerrariumLayer(o: XyzTerrariumOptions): DemLayer {
  const cache = new LruCache<string, Promise<Grid | null>>(96);
  const load = (z: number, x: number, y: number): Promise<Grid | null> => {
    const key = `${z}/${x}/${y}`;
    let p = cache.get(key);
    if (!p) {
      p = (async () => {
        const blob = await (o.getTile ? o.getTile(z, x, y) : fetchTile(o.url, z, x, y));
        if (!blob) return null;
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
        const data = new Float32Array(bmp.width * bmp.height);
        // Alfa 0 = nessun dato (convenzione delle tessere locali generate da scripts/build-tn-tiles.ts).
        for (let i = 0; i < data.length; i++)
          data[i] = px[i * 4 + 3] === 0 ? NaN : decodeTerrarium(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
        const tb = tileBounds3857(z, x, y);
        const res3857 = (tb.maxX - tb.minX) / bmp.width;
        return { data, width: bmp.width, height: bmp.height, originX: tb.minX, originY: tb.maxY, resX: res3857, resY: res3857, nodata: null };
      })().catch((err) => {
        cache.delete(key);
        o.onError?.(o.id, err);
        return null;
      });
      cache.set(key, p);
    }
    return p;
  };
  /** Tessera (z, x, y) o, se manca, il genitore più vicino entro `parentFallback` livelli. */
  const loadOrParent = async (z: number, x: number, y: number): Promise<Grid | null> => {
    for (let d = 0; d <= (o.parentFallback ?? 0) && z - d >= 0; d++) {
      const g = await load(z - d, x >> d, y >> d);
      if (g) return g;
    }
    return null;
  };
  return {
    id: o.id,
    label: o.label,
    resolutionM: o.resolutionM,
    minZoom: o.minZoom ?? 0,
    bounds: o.bounds ?? [-180, -85, 180, 85],
    async sampleBox(b, n, z) {
      if (z < (o.minZoom ?? 0)) return null;
      if (o.bounds && !boxIntersects(b, o.bounds)) return null;
      // Tessere sorgente (al più 4) che coprono il riquadro, al livello min(z, maxzoom).
      const zs = Math.min(z, o.maxzoom);
      const size = (2 * HALF) / 2 ** zs;
      const last = 2 ** zs - 1;
      const col = (mx: number) => Math.max(0, Math.min(last, Math.floor((mx + HALF) / size)));
      const row = (my: number) => Math.max(0, Math.min(last, Math.floor((HALF - my) / size)));
      const px = (b.maxX - b.minX) / n;
      const x0 = col(b.minX + px / 2), x1 = col(b.maxX - px / 2);
      const y0 = row(b.maxY - px / 2), y1 = row(b.minY + px / 2);
      const grids = new Map<string, Grid | null>();
      await Promise.all(
        [...Array((x1 - x0 + 1) * (y1 - y0 + 1)).keys()].map(async (k) => {
          const tx = x0 + (k % (x1 - x0 + 1));
          const ty = y0 + Math.floor(k / (x1 - x0 + 1));
          const ok = !o.hasTile || o.hasTile(zs, tx, ty);
          grids.set(`${tx}/${ty}`, ok ? await loadOrParent(zs, tx, ty) : null);
        }),
      );
      if (![...grids.values()].some(Boolean)) return null;
      const out = new Float32Array(n * n);
      for (let j = 0; j < n; j++) {
        const my = b.maxY - (j + 0.5) * px;
        const ty = row(my);
        for (let i = 0; i < n; i++) {
          const mx = b.minX + (i + 0.5) * px;
          const g = grids.get(`${col(mx)}/${ty}`);
          out[j * n + i] = g ? sampleBilinear(g, mx, my) : NaN;
        }
      }
      return out;
    },
  };
}
