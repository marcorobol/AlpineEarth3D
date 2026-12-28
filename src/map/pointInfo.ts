import * as maplibregl from 'maplibre-gl';
import { ASPECT_SECTORS, aspectSector } from '../dem/aspect';
import type { HdDem } from '../dem/hdDem';
import { lngLatTo3857 } from '../lib/mercator';
import { h } from '../ui/dom';
import { coordsText } from './sharedPin';
import { downloadGpx, geoUrl, waypointGpx, webMapUrl } from './openIn';
import { mapterhornSourceAt } from './terrainCoverage';

/** Zoom del DEM per il punto: pixel di ~1,6 m a 46°. */
const Z = 16;
/** Mezza finestra (m) su cui si stimano pendenza ed esposizione, come lo strato delle pendenze (10 m). */
const HALF_WINDOW_M = 5;

export interface PointTerrain {
  elevation: number | null;
  /** Gradi; null se manca il dato attorno. */
  slope: number | null;
  /** Gradi da nord verso cui scende il pendio. */
  aspect: number | null;
}

/** Quota, pendenza ed esposizione da una griglia n×n di quote (righe verso sud), al pixel (x, y). */
export function terrainAt(heights: Float32Array, n: number, x: number, y: number, cellM: number): PointTerrain {
  const k = Math.max(1, Math.round(HALF_WINDOW_M / cellM));
  // Vicino al bordo la finestra si sposta all'interno della tessera.
  const cx = Math.min(n - 1 - k, Math.max(k, x));
  const cy = Math.min(n - 1 - k, Math.max(k, y));
  const at = (i: number, j: number): number => heights[j * n + i];
  const here = at(x, y);
  const dE = (at(cx + k, cy) - at(cx - k, cy)) / (2 * k * cellM);
  const dN = (at(cx, cy - k) - at(cx, cy + k)) / (2 * k * cellM);
  const elevation = Number.isFinite(here) ? here : null;
  if (!Number.isFinite(dE) || !Number.isFinite(dN)) return { elevation, slope: null, aspect: null };
  return { elevation, slope: (Math.atan(Math.hypot(dE, dN)) * 180) / Math.PI, aspect: ((Math.atan2(-dE, -dN) * 180) / Math.PI + 360) % 360 };
}

const SECTOR_NAMES: Record<string, string> = { N: 'nord', NE: 'nord-est', E: 'est', SE: 'sud-est', S: 'sud', SO: 'sud-ovest', O: 'ovest', NO: 'nord-ovest' };

export const slopeText = (t: PointTerrain): string => {
  if (t.slope === null || t.aspect === null) return 'pendenza non disponibile';
  if (t.slope < 5) return `pendenza ${Math.round(t.slope)}°, quasi in piano`;
  return `pendenza ${Math.round(t.slope)}°, verso ${SECTOR_NAMES[ASPECT_SECTORS[aspectSector(t.aspect)].label]}`;
};

/** Riquadro del punto tenuto premuto: quota dal terreno nudo, fonte, pendenza, coordinate e condivisione. */
export class PointInfo {
  private marker: maplibregl.Marker | null = null;
  private popup: maplibregl.Popup | null = null;
  private request = 0;

  /** Punto e testi del riquadro aperto, per il link e per l'immagine condivisa. */
  current: { at: maplibregl.LngLat; lines: () => string[] } | null = null;

  constructor(
    private readonly map: maplibregl.Map,
    /** Sempre il terreno nudo, anche con edifici e alberi in rilievo. */
    private readonly dem: HdDem,
    private readonly onShare: () => void,
    /** Nome del posto dai nomi già caricati sulla mappa; vuoto se sconosciuto. */
    private readonly placeAt: (lng: number, lat: number) => string = () => '',
  ) {}

  remove(): void {
    this.request++;
    this.popup?.remove();
    this.marker?.remove();
    this.popup = this.marker = null;
    this.current = null;
  }

  /** Segnaposto e riquadro disegnati sull'immagine da condividere. */
  draw(g: CanvasRenderingContext2D, width: number): void {
    if (!this.current) return;
    const { x, y } = this.map.project(this.current.at);
    drawPoint(g, x, y, width, this.current.lines());
  }

  async show(at: maplibregl.LngLat): Promise<void> {
    this.remove();
    const req = this.request;
    const { lng, lat } = at.wrap();
    const elevation = h('strong', { class: 'point-elevation' }, ['…']);
    const slope = h('p', {}, []);
    const place = h('p', { class: 'point-place' }, [this.placeAt(lng, lat)]);
    const source = h('p', { class: 'point-source' }, []);
    const coords = h('button', { type: 'button', class: 'point-coords', title: 'Copia le coordinate', onclick: () => void navigator.clipboard?.writeText(coordsText(lat, lng)).then(() => (coords.textContent = 'Copiate ✓')) }, [coordsText(lat, lng)]);
    this.current = { at, lines: () => [elevation, place, slope, source, coords].map((e) => e.textContent ?? '').map((t) => (t.startsWith('Copiate') ? coordsText(lat, lng) : t)).filter(Boolean) };
    let metres: number | null = null;
    const other = /Android/i.test(navigator.userAgent)
      ? h('a', { href: geoUrl(lat, lng) }, ['Apri in altre app'])
      : typeof navigator.share === 'function'
        ? h('button', { type: 'button', onclick: () => void navigator.share({ title: place.textContent || 'Punto', url: webMapUrl(lat, lng) }).catch(() => undefined) }, ['Apri in altre app'])
        : null;
    const apps = h('div', { class: 'point-apps' }, [
      other,
      h('button', { type: 'button', onclick: () => downloadGpx(waypointGpx(lat, lng, place.textContent || 'Punto', metres), 'punto.gpx') }, ['Scarica punto GPX']),
    ]);
    const content = h('div', { class: 'point-info' }, [elevation, place, slope, source, coords, apps, h('button', { type: 'button', class: 'card-share', onclick: () => this.onShare() }, ['Condividi questo punto'])]);
    this.marker = new maplibregl.Marker({ element: h('div', { class: 'shared-pin', role: 'img', 'aria-label': 'Punto scelto' }, [h('span')]), anchor: 'bottom' }).setLngLat(at).addTo(this.map);
    this.popup = new maplibregl.Popup({ offset: 26, className: 'shared-pin-popup', maxWidth: '260px' }).setLngLat(at).setDOMContent(content).addTo(this.map);
    this.popup.on('close', () => {
      if (req === this.request) this.remove();
    });

    const [mx, my] = lngLatTo3857(lng, lat);
    const half = Math.PI * 6378137;
    const tile = (2 * half) / 2 ** Z;
    const tx = (mx + half) / tile;
    const ty = (half - my) / tile;
    try {
      const heights = await this.dem.pixelHeights(Z, Math.floor(tx), Math.floor(ty));
      if (req !== this.request) return;
      const cellM = (tile / 256) * Math.cos((lat * Math.PI) / 180);
      const t = terrainAt(heights, 256, Math.floor((tx % 1) * 256), Math.floor((ty % 1) * 256), cellM);
      metres = t.elevation;
      elevation.textContent = t.elevation === null ? 'quota non disponibile' : `${Math.round(t.elevation).toLocaleString('it-IT')} m`;
      slope.textContent = slopeText(t);
      const layer = this.dem.layerAt(lng, lat, Z)?.layer;
      const label = layer?.label === 'Mapterhorn' ? (mapterhornSourceAt(this.map, lng, lat)?.info?.label ?? 'Mapterhorn') : layer?.label;
      source.textContent = label ? `Terreno: ${label}` : '';
    } catch {
      if (req === this.request) elevation.textContent = 'quota non disponibile';
    }
  }
}

/** Segnaposto in (x, y) e riquadro sopra (o sotto, se non c'è spazio), tenuto dentro l'immagine. Primo testo in grande. */
export function drawPoint(g: CanvasRenderingContext2D, x: number, y: number, width: number, lines: string[]): void {
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x - 4, y - 10, x - 12, y - 14, x - 12, y - 22);
  g.arc(x, y - 22, 12, Math.PI, 0);
  g.bezierCurveTo(x + 12, y - 14, x + 4, y - 10, x, y);
  g.fillStyle = '#e06c7d';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.beginPath();
  g.arc(x, y - 22, 4.5, 0, 2 * Math.PI);
  g.fillStyle = '#ffffff';
  g.fill();

  const font = (i: number): string => `${i === 0 ? '700 22px' : '13px'} system-ui, sans-serif`;
  const step = (i: number): number => (i === 0 ? 28 : 18);
  const w = Math.max(...lines.map((t, i) => ((g.font = font(i)), g.measureText(t).width))) + 24;
  const height = lines.reduce((s, _, i) => s + step(i), 0) + 14;
  const left = Math.max(8, Math.min(width - w - 8, x - w / 2));
  const top = y - 44 - height > 8 ? y - 44 - height : y + 10;
  g.fillStyle = 'rgba(240, 243, 246, 0.96)';
  g.beginPath();
  g.roundRect(left, top, w, height, 12);
  g.fill();
  g.fillStyle = '#1d2a36';
  g.textBaseline = 'alphabetic';
  let line = top + 8;
  lines.forEach((t, i) => {
    line += step(i);
    g.font = font(i);
    g.fillText(t, left + 12, line - 6);
  });
}
