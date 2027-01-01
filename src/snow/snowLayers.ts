import type * as maplibregl from 'maplibre-gl';
import { h } from '../ui/dom';
import { legendClose } from '../ui/legendClose';
import { SNOW_ATTRIBUTION, SNOW_BOUNDS, SNOW_PRODUCTS, SNOW_VERSION, type SnowKind } from './snowProducts';

const KINDS: SnowKind[] = ['snow', 'wet'];
const id = (k: SnowKind): string => `snow-${k}`;
/** La data si richiede di nuovo dopo tre ore o spostandosi di oltre mezzo grado. */
const REFRESH_MS = 3 * 3_600_000;

interface Loaded {
  date: string | null;
  at: number;
  lng: number;
  lat: number;
}

const fmtDate = (d: string): string => new Date(`${d}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

/** Strati neve e neve bagnata sul terreno, con la legenda e la data dell'ultimo passaggio sempre in vista. */
export class SnowLayers {
  readonly legend: HTMLElement;
  private readonly on: Record<SnowKind, boolean> = { snow: false, wet: false };
  private readonly loaded: Partial<Record<SnowKind, Loaded>> = {};
  private readonly lines: Record<SnowKind, HTMLElement>;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
    private readonly beforeLayer: () => string | undefined,
    private readonly onClose: (kind: SnowKind) => void = () => undefined,
  ) {
    const swatch = (color: string, label: string): HTMLElement => h('span', { class: 'snow-key' }, [h('i', { style: `background:${color}` }), label]);
    this.lines = {
      snow: h('div', {}, []),
      wet: h('div', {}, []),
    };
    this.legend = h('section', { class: 'snow-legend', 'aria-label': 'Neve dal satellite', hidden: true }, [this.lines.snow, this.lines.wet]);
    this.keys = {
      snow: [swatch('rgb(110,210,255)', 'neve'), swatch('rgba(255,180,0,0.7)', 'nuvole')],
      wet: [swatch('rgb(0,100,255)', 'bagnata'), swatch('rgb(175,180,190)', 'non osservabile')],
    };
    map.on('moveend', () => KINDS.forEach((k) => void this.refresh(k)));
    map.on('style.load', () => KINDS.forEach((k) => this.draw(k)));
  }

  private readonly keys: Record<SnowKind, HTMLElement[]>;

  setOn(kind: SnowKind, on: boolean): void {
    this.on[kind] = on;
    this.legend.hidden = !KINDS.some((k) => this.on[k]);
    this.lines[kind].replaceChildren();
    if (!on) return this.remove(kind);
    this.describe(kind, 'cerco l’ultimo passaggio…');
    delete this.loaded[kind];
    void this.refresh(kind);
  }

  /** `short`: la stessa notizia per il pannello inverno, dove sta su una riga. */
  private describe(kind: SnowKind, status: string, short = status): void {
    this.lines[kind].replaceChildren(h('span', { class: 'snow-short' }, [short]), legendClose(SNOW_PRODUCTS[kind].label.toLowerCase(), () => this.onClose(kind)), h('strong', {}, [`${SNOW_PRODUCTS[kind].label}: ${status}`]), h('span', { class: 'snow-detail' }, [SNOW_PRODUCTS[kind].detail]), ...this.keys[kind]);
  }

  private async refresh(kind: SnowKind): Promise<void> {
    if (!this.on[kind]) return;
    if (!this.workerUrl) return this.describe(kind, 'non disponibile in questa installazione');
    const c = this.map.getCenter();
    const prev = this.loaded[kind];
    if (prev && Date.now() - prev.at < REFRESH_MS && Math.hypot(c.lng - prev.lng, c.lat - prev.lat) < 0.5) return;
    const [w, s, e, n] = SNOW_BOUNDS;
    if (c.lng < w || c.lng > e || c.lat < s || c.lat > n) {
      this.remove(kind);
      return this.describe(kind, 'solo sulle Alpi');
    }
    const mine: Loaded = { date: prev?.date ?? null, at: Date.now(), lng: c.lng, lat: c.lat };
    this.loaded[kind] = mine;
    try {
      const res = await fetch(`${this.workerUrl}/snow/latest?c=${kind}&lon=${c.lng.toFixed(1)}&lat=${c.lat.toFixed(1)}`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { date } = (await res.json()) as { date: string | null };
      if (!this.on[kind] || this.loaded[kind] !== mine) return;
      if (date !== mine.date) this.remove(kind);
      mine.date = date;
      this.describe(kind, date ? `passaggi fino al ${fmtDate(date)}` : 'nessun passaggio recente', date ? `al ${new Date(`${date}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : 'nessun passaggio');
      this.draw(kind);
    } catch {
      if (this.loaded[kind] !== mine) return;
      delete this.loaded[kind];
      this.describe(kind, 'non disponibile ora');
    }
  }

  private draw(kind: SnowKind): void {
    const date = this.loaded[kind]?.date;
    if (!this.on[kind] || !date) return;
    try {
      if (!this.map.getSource(id(kind)))
        this.map.addSource(id(kind), {
          type: 'raster',
          tiles: [`${new URL(this.workerUrl!, location.href).href.replace(/\/$/, '')}/snow/${kind}/${date}/{z}/{x}/{y}.png?v=${SNOW_VERSION}`],
          tileSize: 512,
          minzoom: 8,
          maxzoom: 12,
          bounds: SNOW_BOUNDS,
          attribution: SNOW_ATTRIBUTION,
        });
      if (!this.map.getLayer(id(kind))) this.map.addLayer({ id: id(kind), type: 'raster', source: id(kind), paint: { 'raster-fade-duration': 0 } }, this.beforeLayer());
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  private remove(kind: SnowKind): void {
    if (this.map.getLayer(id(kind))) this.map.removeLayer(id(kind));
    if (this.map.getSource(id(kind))) this.map.removeSource(id(kind));
  }
}
