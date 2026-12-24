import { addProtocol } from 'maplibre-gl';
import { ASPECT_PALETTE, aspectRadius, colorizeAspect } from './aspect';
import { DEFAULT_SLOPE_PALETTE, slopeById } from '../config/slopePalettes';
import { LruCache } from '../lib/async';
import { groundPixelM, m3857ToLngLat, tileBounds3857 } from '../lib/mercator';
import { HD_TILE_SIZE, type HdDem } from './hdDem';
import { colorizeSlope, padHeights, slopeDegrees, slopeRadius, type AdjacentTiles } from './slope';

/** Protocollo delle tessere di pendenza derivate dal DTM. */
export const SLOPE_PROTOCOL = 'hdslope';
/**
 * Lo strato esiste dalle tessere z10 in su (fino a circa 210 m per pixel): nelle viste inclinate
 * arrivano alle montagne sullo sfondo. Con il limite a z12, da Sasso Pordoi a zoom 13 tutta la Sella
 * sullo sfondo restava senza colori, con un taglio dritto a metà schermo (osservato 2026-12-08).
 * Sotto z10 niente.
 */
export const SLOPE_MINZOOM = 10;
/**
 * Il terreno chiede le tessere DEM al livello di un passo doppio di quello dichiarato (MapLibre 6.21:
 * `TerrainTileManager.deltaZoom = 1`; con 256 px carica le z15 a zoom 15) e scende al livello inferiore,
 * mentre una sorgente raster arrotonda al livello più vicino. Con lo stesso passo dichiarato,
 * ombreggiatura e pendenze chiedevano un livello in più di quello della mesh: misurato al Sassolungo
 * a zoom 15 (2026-12-08), 64 tessere DEM in più su 72 dell'ombreggiatura (122 richieste) e 56 su 62
 * delle pendenze (114 richieste). Dichiarate al passo doppio, e con l'arrotondamento del terreno
 * (demOverlayLevel in main.ts), ne chiedono zero.
 */
export const TERRAIN_DEM_FACTOR = 2;

/** URL delle tessere per la sorgente raster di MapLibre: `protocollo://{z}/{x}/{y}?p=<colorazione>`. */
export const slopeTilesUrl = (protocol: string, paletteId: string): string => `${protocol}://{z}/{x}/{y}?p=${paletteId}`;

const SLOPE_URL = /^[a-z0-9-]+:\/\/(\d+)\/(\d+)\/(\d+)(?:\?p=([a-z0-9-]+))?$/;

/** Tessera e colorazione richieste da `slopeTilesUrl`. */
export function parseSlopeUrl(url: string): { z: number; x: number; y: number; palette: string } {
  const m = SLOPE_URL.exec(url);
  if (!m) throw new Error(`URL pendenze non valido: ${url}`);
  return { z: +m[1], x: +m[2], y: +m[3], palette: m[4] ?? DEFAULT_SLOPE_PALETTE };
}

/**
 * Tessere RGBA della pendenza, derivate dal DTM fuso, indipendentemente dal terreno visualizzato.
 * Con il DSM visibile possono essere necessarie richieste aggiuntive per il DTM.
 */
export class SlopeTiles {
  /** Quote decodificate per tessera DEM (256 KB ciascuna): le vicine servono ai bordi. */
  private readonly heights = new LruCache<string, Promise<Float32Array>>(128);
  private stats = { tiles: 0, computeMs: 0, totalMs: 0 };

  constructor(private readonly hd: HdDem) {}

  /** Scarta le quote derivate dopo un cambio del DEM sottostante. */
  clear(): void {
    this.heights.clear();
  }

  async tile(z: number, x: number, y: number, paletteId: string): Promise<ArrayBuffer> {
    const n = HD_TILE_SIZE;
    // Prima la tessera e le vicine (il DEM può essere ancora in arrivo), poi il cronometro.
    const h = await this.heightsOf(z, x, y);
    const nb = await this.around(z, x, y);
    const b = tileBounds3857(z, x, y);
    const [, lat] = m3857ToLngLat((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    const cellM = groundPixelM(z, n, lat);
    const radius = slopeRadius(cellM);
    const t0 = performance.now();
    const aspect = paletteId === ASPECT_PALETTE;
    const r = aspect ? aspectRadius(cellM) : radius;
    const padded = padHeights(h, n, nb, r + 1);
    const canvas = new OffscreenCanvas(n, n);
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(n, n);
    if (aspect) colorizeAspect(padded, n, cellM, r, img.data);
    else colorizeSlope(slopeDegrees(padded, n, cellM, radius), slopeById(paletteId), img.data);
    ctx.putImageData(img, 0, 0);
    const t1 = performance.now();
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    this.stats.tiles++;
    this.stats.computeMs += t1 - t0;
    this.stats.totalMs += performance.now() - t0;
    return blob.arrayBuffer();
  }

  /** Quote della tessera, decodificate una volta sola. */
  private heightsOf(z: number, x: number, y: number): Promise<Float32Array> {
    const key = `${z}/${x}/${y}`;
    let p = this.heights.get(key);
    if (!p) {
      p = this.hd.pixelHeights(z, x, y);
      p.catch(() => this.heights.delete(key));
      this.heights.set(key, p);
    }
    return p;
  }

  /** Vicine (lati e diagonali) solo se il loro DEM è già in cache o in costruzione: nessuna richiesta in più. */
  private async around(z: number, x: number, y: number): Promise<AdjacentTiles> {
    const at = async (dx: number, dy: number): Promise<Float32Array | undefined> =>
      this.hd.peek(z, x + dx, y + dy) ? this.heightsOf(z, x + dx, y + dy) : undefined;
    const [northWest, north, northEast, west, east, southWest, south, southEast] = await Promise.all([
      at(-1, -1), at(0, -1), at(1, -1), at(-1, 0), at(1, 0), at(-1, 1), at(0, 1), at(1, 1),
    ]);
    return { northWest, north, northEast, west, east, southWest, south, southEast };
  }

  /** Millisecondi di calcolo per tessera (media): margine, pendenza e colori, senza la codifica PNG. */
  averageComputeMs(): number {
    return this.stats.tiles ? this.stats.computeMs / this.stats.tiles : 0;
  }

  /** Millisecondi per tessera (media) dalla tessera DEM disponibile al PNG pronto, codifica inclusa. */
  averageBuildMs(): number {
    return this.stats.tiles ? this.stats.totalMs / this.stats.tiles : 0;
  }

  builtTiles(): number {
    return this.stats.tiles;
  }
}

/** Protocollo `hdslope://{z}/{x}/{y}?p=<colorazione>` per la sorgente raster di MapLibre. */
export function registerSlopeProtocol(slope: SlopeTiles, protocol = SLOPE_PROTOCOL): void {
  addProtocol(protocol, async (params) => {
    const t = parseSlopeUrl(params.url);
    return { data: await slope.tile(t.z, t.x, t.y, t.palette) };
  });
}
