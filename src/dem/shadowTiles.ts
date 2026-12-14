import { addProtocol } from 'maplibre-gl';
import { LruCache } from '../lib/async';
import { groundPixelM, m3857ToLngLat, tileBounds3857 } from '../lib/mercator';
import { HD_TILE_SIZE, type HdDem } from './hdDem';
import { colorizeShadow, padForShadow, SHADOW_MARGIN, shadowMask } from './shadow';
import type { AdjacentTiles } from './slope';

/** Protocollo delle tessere d'ombra del sole derivate dal DEM. */
export const SHADOW_PROTOCOL = 'hdshadow';

/** Livello minimo dello strato: come le pendenze, dalle tessere z10 (sullo sfondo delle viste inclinate). */
export const SHADOW_MINZOOM = 10;

/** Sole in posizione quantizzata: a mezzo grado le tessere di due passi vicini coincidono e si riusa la cache del browser. */
export const roundSun = (deg: number): number => Math.round(deg * 2) / 2;

/** URL delle tessere per la sorgente raster di MapLibre: `protocollo://{z}/{x}/{y}?az=<°>&alt=<°>`. */
export const shadowTilesUrl = (protocol: string, azimuthDeg: number, altitudeDeg: number): string =>
  `${protocol}://{z}/{x}/{y}?az=${roundSun(azimuthDeg)}&alt=${roundSun(altitudeDeg)}`;

const SHADOW_URL = /^[a-z0-9-]+:\/\/(\d+)\/(\d+)\/(\d+)\?az=(-?[\d.]+)&alt=(-?[\d.]+)$/;

/** Tessera e posizione del sole richieste da `shadowTilesUrl`. */
export function parseShadowUrl(url: string): { z: number; x: number; y: number; azimuth: number; altitude: number } {
  const m = SHADOW_URL.exec(url);
  if (!m) throw new Error(`URL ombre non valido: ${url}`);
  return { z: +m[1], x: +m[2], y: +m[3], azimuth: +m[4], altitude: +m[5] };
}

/**
 * Tessere RGBA dell'ombra del sole, derivate dal DEM del terreno visualizzato (con il DSM fanno ombra anche alberi
 * ed edifici). Le quote delle tessere vicine servono per le ombre che attraversano il bordo.
 */
export class ShadowTiles {
  /** Quote decodificate per tessera DEM (256 KB ciascuna). */
  private readonly heights = new LruCache<string, Promise<Float32Array>>(160);
  private stats = { tiles: 0, computeMs: 0, totalMs: 0 };

  /** Sole (arrotondato) delle tessere richieste in questo momento: le richieste per un sole diverso sono superate. */
  private current: { azimuth: number; altitude: number } | undefined;

  constructor(private readonly hd: () => HdDem) {}

  /**
   * Il sole che la mappa sta chiedendo adesso. Muovendo in fretta il cursore dell'ora le richieste dei passi
   * precedenti sono ancora in coda: senza questo si calcolerebbero tutte, una dopo l'altra, e le ombre continuerebbero
   * a cambiare per diversi secondi dopo che il cursore si è fermato.
   */
  setCurrent(azimuthDeg: number, altitudeDeg: number): void {
    this.current = { azimuth: roundSun(azimuthDeg), altitude: roundSun(altitudeDeg) };
  }

  private obsolete(azimuthDeg: number, altitudeDeg: number, signal?: AbortSignal): boolean {
    if (signal?.aborted) return true;
    return !!this.current && (this.current.azimuth !== roundSun(azimuthDeg) || this.current.altitude !== roundSun(altitudeDeg));
  }

  /** Scarta le quote derivate dopo un cambio del DEM sottostante (DTM ↔ DSM, nuovi dati). */
  clear(): void {
    this.heights.clear();
  }

  async tile(z: number, x: number, y: number, azimuthDeg: number, altitudeDeg: number, signal?: AbortSignal): Promise<ArrayBuffer> {
    const n = HD_TILE_SIZE;
    // Prima la tessera e le vicine (il DEM può essere ancora in arrivo), poi il cronometro.
    if (this.obsolete(azimuthDeg, altitudeDeg, signal)) throw abortError();
    const h = await this.heightsOf(z, x, y);
    const nb = altitudeDeg > 0 ? await this.around(z, x, y) : {};
    if (this.obsolete(azimuthDeg, altitudeDeg, signal)) throw abortError();
    const t0 = performance.now();
    const b = tileBounds3857(z, x, y);
    const [, lat] = m3857ToLngLat((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
    const cellM = groundPixelM(z, n, lat);
    // Notte: tutto in ombra, senza margine né vicine.
    const margin = altitudeDeg > 0 ? SHADOW_MARGIN : 0;
    const mask = shadowMask(padForShadow(h, n, nb, margin), n, margin, cellM, azimuthDeg, altitudeDeg);
    const canvas = new OffscreenCanvas(n, n);
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(n, n);
    colorizeShadow(mask, img.data);
    ctx.putImageData(img, 0, 0);
    const t1 = performance.now();
    if (this.obsolete(azimuthDeg, altitudeDeg, signal)) throw abortError();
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
      p = this.hd().pixelHeights(z, x, y);
      p.catch(() => this.heights.delete(key));
      this.heights.set(key, p);
    }
    return p;
  }

  /**
   * Le vicine: i quattro lati si caricano se mancano (con il terreno inclinato le tessere vicine sono a livelli diversi:
   * senza, l'ombra si interrompe sulla giunzione); le diagonali solo se il loro DEM è già in cache o in costruzione.
   * Una vicina che non si carica manca: nessun ostacolo oltre quel bordo, l'ombra è valida ma più corta.
   */
  private async around(z: number, x: number, y: number): Promise<AdjacentTiles> {
    const last = 2 ** z - 1;
    const load = (dx: number, dy: number, always: boolean): Promise<Float32Array | undefined> => {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx > last || ny < 0 || ny > last) return Promise.resolve(undefined);
      if (!always && !this.hd().peek(z, nx, ny)) return Promise.resolve(undefined);
      return this.heightsOf(z, nx, ny).catch(() => undefined);
    };
    const [northWest, north, northEast, west, east, southWest, south, southEast] = await Promise.all([
      load(-1, -1, false), load(0, -1, true), load(1, -1, false), load(-1, 0, true), load(1, 0, true), load(-1, 1, false), load(0, 1, true), load(1, 1, false),
    ]);
    return { northWest, north, northEast, west, east, southWest, south, southEast };
  }

  /** Millisecondi di calcolo per tessera (media): margine, raggi e colori, senza la codifica PNG. */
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

/** Richiesta superata: MapLibre scarta le risposte interrotte senza segnalarle come errori. */
const abortError = (): Error => new DOMException('Tessera d’ombra superata', 'AbortError');

/** Protocollo `hdshadow://{z}/{x}/{y}?az=<°>&alt=<°>` per la sorgente raster di MapLibre. */
export function registerShadowProtocol(shadow: ShadowTiles, protocol = SHADOW_PROTOCOL): void {
  addProtocol(protocol, async (params, abortController) => {
    const t = parseShadowUrl(params.url);
    return { data: await shadow.tile(t.z, t.x, t.y, t.azimuth, t.altitude, abortController?.signal) };
  });
}
