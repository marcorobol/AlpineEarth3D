import { fromArrayBuffer } from 'geotiff';
import { sampleBilinear, type Grid } from './grid';
import { m3857ToLngLat, tileBounds3857, tilePixelCenter, groundPixelM } from '../lib/mercator';
import { utmLattice } from '../lib/lattice';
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
  /** Quote della tessera n×n (NaN dove manca il dato), o null se lo strato non contribuisce. */
  sample(z: number, x: number, y: number, n: number): Promise<Float32Array | null>;
}

export function tileIntersects(z: number, x: number, y: number, b: [number, number, number, number]): boolean {
  const t = tileBounds3857(z, x, y);
  const [w, s] = m3857ToLngLat(t.minX, t.minY);
  const [e, nn] = m3857ToLngLat(t.maxX, t.maxY);
  return w < b[2] && e > b[0] && s < b[3] && nn > b[1];
}

async function decodeGeoTiff(buf: ArrayBuffer): Promise<Grid> {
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

export interface WcsLayerOptions {
  id: string;
  label: string;
  endpoint: string;
  coverageId: string;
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
    async sample(z, x, y, n) {
      if (z < o.minZoom || !tileIntersects(z, x, y, o.bounds)) return null;
      const b = tileBounds3857(z, x, y);
      const proj = utmLattice(b, n);
      const corners = [proj(-0.5, -0.5), proj(n - 0.5, -0.5), proj(-0.5, n - 0.5), proj(n - 0.5, n - 0.5)];
      const [, latC] = m3857ToLngLat((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
      const step = Math.max(o.resolutionM, groundPixelM(z, n, latC));
      const margin = 3 * step;
      const minE = Math.min(...corners.map((c) => c[0])) - margin;
      const maxE = Math.max(...corners.map((c) => c[0])) + margin;
      const minN = Math.min(...corners.map((c) => c[1])) - margin;
      const maxN = Math.max(...corners.map((c) => c[1])) + margin;
      const w = Math.max(2, Math.ceil((maxE - minE) / step));
      const h = Math.max(2, Math.ceil((maxN - minN) / step));
      const url = buildWcsUrl(o.endpoint, o.coverageId, { minE, maxE, minN, maxN }, step > o.resolutionM * 1.01 ? [w, h] : null);
      try {
        const buf = await o.semaphore.run(async () => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const type = res.headers.get('content-type') ?? '';
          if (!type.includes('tiff')) throw new Error(`risposta non GeoTIFF (${type})`);
          return res.arrayBuffer();
        });
        const grid = await decodeGeoTiff(buf);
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
  onError?: (layerId: string, err: unknown) => void;
}

/** Strato da tessere Terrarium XYZ (es. Mapterhorn); oltre maxzoom ricampiona dal genitore. */
export function xyzTerrariumLayer(o: XyzTerrariumOptions): DemLayer {
  const cache = new LruCache<string, Promise<Grid | null>>(96);
  const load = (z: number, x: number, y: number): Promise<Grid | null> => {
    const key = `${z}/${x}/${y}`;
    let p = cache.get(key);
    if (!p) {
      p = (async () => {
        const res = await fetch(o.url.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`));
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bmp = await createImageBitmap(await res.blob());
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
  return {
    id: o.id,
    label: o.label,
    resolutionM: o.resolutionM,
    minZoom: o.minZoom ?? 0,
    bounds: o.bounds ?? [-180, -85, 180, 85],
    async sample(z, x, y, n) {
      if (z < (o.minZoom ?? 0)) return null;
      if (o.bounds && !tileIntersects(z, x, y, o.bounds)) return null;
      const d = Math.max(0, z - o.maxzoom);
      if (o.hasTile && !o.hasTile(z - d, x >> d, y >> d)) return null;
      const grid = await load(z - d, x >> d, y >> d);
      if (!grid) return null;
      const b = tileBounds3857(z, x, y);
      const out = new Float32Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const [mx, my] = tilePixelCenter(b, n, i, j);
          out[j * n + i] = sampleBilinear(grid, mx, my);
        }
      return out;
    },
  };
}
