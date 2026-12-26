import type * as maplibregl from 'maplibre-gl';

/** Coperture delle mappe meteo: fuori dal modello righe oblique, tessere in arrivo con l'icona di caricamento. */
export const OUTSIDE = 'meteo-outside';
export const LOADING = 'meteo-loading';
/** Attesa prima di mostrare il caricamento: le tessere veloci (riproduzione delle ore) non fanno lampeggiare. */
const DELAY_MS = 250;

type Ring = [number, number][];
export type Box = [number, number, number, number];

export const bounds = (ring: Ring): Box => [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];

const area = (ring: Ring): number => ring.slice(1).reduce((s, p, i) => s + ring[i][0] * p[1] - p[0] * ring[i][1], 0);

/** Tutto il mondo tranne il dominio del modello, o null per un modello globale. */
export function outsidePolygon(domain: Ring): GeoJSON.Polygon | null {
  const [w, , e] = bounds(domain);
  if (e - w >= 359) return null;
  const world: Ring = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  // Il buco deve girare al contrario dell'anello esterno.
  const hole = Math.sign(area(domain)) === Math.sign(area(world)) ? [...domain].reverse() : domain;
  return { type: 'Polygon', coordinates: [world, hole] };
}

/** `z/x/y` in fondo all'indirizzo di una tessera, o null (metadati). */
export function tileOf(url: string): string | null {
  return /\/(\d+\/\d+\/\d+)$/.exec(url)?.[1] ?? null;
}

/** Rettangolo di una tessera `z/x/y`, ritagliato su `limit`; null se resta fuori. */
export function tilePolygon(tile: string, limit: Box): GeoJSON.Polygon | null {
  const [z, x, y] = tile.split('/').map(Number);
  const lng = (i: number): number => (i / 2 ** z) * 360 - 180;
  const lat = (j: number): number => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / 2 ** z))) * 180) / Math.PI;
  const w = Math.max(lng(x), limit[0]);
  const s = Math.max(lat(y + 1), limit[1]);
  const e = Math.min(lng(x + 1), limit[2]);
  const n = Math.min(lat(y), limit[3]);
  if (w >= e || s >= n) return null;
  return { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] };
}

/** Disegno ripetibile su una tela quadrata di `size` pixel CSS (al doppio della risoluzione). */
function pattern(size: number, paint: (g: CanvasRenderingContext2D) => void): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 2;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.scale(2, 2);
  paint(g);
  return g.getImageData(0, 0, size * 2, size * 2);
}

function stripes(): ImageData {
  return pattern(16, (g) => {
    g.fillStyle = 'rgba(30,41,59,0.22)';
    g.fillRect(0, 0, 16, 16);
    g.strokeStyle = 'rgba(30,41,59,0.6)';
    g.lineWidth = 3;
    for (const o of [-16, 0, 16]) {
      g.beginPath();
      g.moveTo(o - 2, 18);
      g.lineTo(o + 18, -2);
      g.stroke();
    }
  });
}

/** Rotella di caricamento: otto punti in cerchio, dal pieno al tenue. */
function spinner(): ImageData {
  return pattern(64, (g) => {
    g.fillStyle = 'rgba(241,245,249,0.6)';
    g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.fillStyle = `rgba(30,41,59,${0.2 + i * 0.1})`;
      g.beginPath();
      g.arc(32 + 10 * Math.cos(a), 32 + 10 * Math.sin(a), 2.6, 0, 2 * Math.PI);
      g.fill();
    }
  });
}

export class MeteoMasks {
  private domain: Ring | null = null;
  /** Finché non arriva la prima tessera del modello è in caricamento tutto il dominio. */
  private first = true;
  private readonly pending = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private on = false;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly beforeLayer: () => string | undefined,
  ) {}

  setDomain(domain: Ring): void {
    if (this.on && this.domain && bounds(domain).join() === bounds(this.domain).join()) return this.draw();
    this.on = true;
    this.domain = domain;
    this.first = true;
    this.draw();
  }

  /** Una richiesta di tessera parte; restituisce la funzione da chiamare quando finisce. */
  track(url: string): () => void {
    const tile = tileOf(url);
    if (!tile) return () => undefined;
    this.pending.set(tile, (this.pending.get(tile) ?? 0) + 1);
    this.schedule();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const n = (this.pending.get(tile) ?? 1) - 1;
      if (n > 0) this.pending.set(tile, n);
      else this.pending.delete(tile);
      this.schedule();
    };
  }

  /** Ci sono tessere in attesa. */
  get busy(): boolean {
    return this.pending.size > 0;
  }

  /** La prima tessera è arrivata: da qui contano solo quelle in attesa. */
  loaded(): void {
    this.first = false;
    this.schedule();
  }

  hide(): void {
    this.on = false;
    this.domain = null;
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const id of [LOADING, OUTSIDE]) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
      if (this.map.getSource(id)) this.map.removeSource(id);
    }
  }

  private schedule(): void {
    if (!this.on || this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.draw();
    }, DELAY_MS);
  }

  private draw(): void {
    if (!this.on || !this.domain) return;
    const limit = bounds(this.domain);
    const outside = outsidePolygon(this.domain);
    const loading: (GeoJSON.Polygon | null)[] = this.first ? [{ type: 'Polygon', coordinates: [this.domain.map(([x, y]) => [x, Math.max(-85, Math.min(85, y))])] }] : [...this.pending.keys()].map((t) => tilePolygon(t, limit));
    try {
      this.fill(LOADING, spinner, loading.filter((p) => p !== null));
      this.fill(OUTSIDE, stripes, outside ? [outside] : []);
    } catch {
      // Stile non ancora caricato: si ridisegna con style.load.
    }
  }

  private fill(id: string, image: () => ImageData, polygons: GeoJSON.Polygon[]): void {
    const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: polygons.map((geometry) => ({ type: 'Feature', properties: {}, geometry })) };
    if (!this.map.hasImage(id)) this.map.addImage(id, image(), { pixelRatio: 2 });
    const src = this.map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else this.map.addSource(id, { type: 'geojson', data });
    // Sotto i nomi e le frecce del vento.
    const before = this.map.getLayersOrder().find((l) => l === 'meteo-wind-casing' || this.map.getLayer(l)?.type === 'symbol') ?? this.beforeLayer();
    if (!this.map.getLayer(id)) this.map.addLayer({ id, type: 'fill', source: id, paint: { 'fill-pattern': id } }, before);
  }
}
