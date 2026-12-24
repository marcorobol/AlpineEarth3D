import type * as maplibregl from 'maplibre-gl';
import type { HdDem } from '../dem/hdDem';
import { lngLatTo3857 } from '../lib/mercator';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { heightSampler } from './elevation';
import { CellCache, CELL_TTL_MS } from './cellCache';
import { cellSize, GRID_N, gridCells, needsGrid } from './grid';
import { fetchForecast, GRID_VARS, OPEN_METEO_ATTRIBUTION, type Hourly } from './openMeteo';
import { HEIGHTS_SPAN, RainVolumeLayer, type RainField } from './rainVolume';

const SOURCE = 'weather-wind';
const ARROWS = 'weather-wind-arrows';
const IMAGE = 'weather-arrow';
const DAYS = 3;
const HEIGHTS_M = 192;
/** Pausa dopo l'ultimo movimento prima di chiedere celle nuove, per non pagare quelle solo attraversate. */
const SETTLE_MS = 1500;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

interface Grid {
  lng: number;
  lat: number;
  cellM: number;
  at: number;
  centres: { lng: number; lat: number }[];
  data: Hourly[];
  heights: Float32Array;
  top: number;
}

/** Freccia verso nord, disegnata per essere colorata (icona SDF). */
function arrowImage(): ImageData {
  const s = 48;
  const g = Object.assign(document.createElement('canvas'), { width: s, height: s }).getContext('2d')!;
  g.beginPath();
  for (const [i, [x, y]] of [[24, 3], [37, 22], [28, 21], [28, 45], [20, 45], [20, 21], [11, 22]].entries()) g[i ? 'lineTo' : 'moveTo'](x, y);
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, s, s);
}

/**
 * Pioggia (colonne) e vento (frecce sul terreno) previsti sulla vista, con una barra delle ore. Si richiede solo a
 * strato acceso e a mappa ferma; una griglia di 100 punti conta come circa 100 chiamate Open-Meteo.
 */
export class WeatherLayers {
  readonly bar: HTMLElement;
  private readonly rain = new RainVolumeLayer();
  private readonly slider: HTMLInputElement;
  private readonly label: HTMLElement;
  private readonly note: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private grid: Grid | null = null;
  private on = false;
  private hour = 0;
  private timer = 0;
  private request = 0;
  private settle = 0;
  private readonly cache = new CellCache(storage());

  constructor(
    private readonly map: maplibregl.Map,
    private readonly hd: () => HdDem,
    private readonly beforeLayer: () => string | undefined,
    private readonly notify: (text: string) => void,
  ) {
    this.slider = h('input', { type: 'range', min: '0', max: String(DAYS * 24 - 1), value: '0', class: 'weather-slider', 'aria-label': 'Ora della previsione' });
    this.slider.addEventListener('input', () => this.setHour(Number(this.slider.value)));
    this.label = h('strong', { class: 'weather-when' });
    this.note = h('span', { class: 'weather-bar-note' });
    this.playBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Riproduci le ore', onclick: () => (this.timer ? this.stop() : this.play()) }, ['▶']);
    const legend = h('div', { class: 'weather-legend', 'aria-hidden': 'true' }, [h('span', { class: 'weather-ramp' }), '0,1 – 12+ mm/h · lilla: neve · frecce: vento km/h']);
    this.bar = h('section', { class: 'weather-bar', 'aria-label': 'Previsione sulla mappa', hidden: true }, [
      h('div', { class: 'weather-bar-head' }, [this.playBtn, this.label, this.note, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Togli la previsione dalla mappa', onclick: () => this.setOn(false) }, [svg(ICON.close)])]),
      this.slider,
      legend,
    ]);
    map.on('moveend', () => {
      window.clearTimeout(this.settle);
      this.settle = window.setTimeout(() => void this.refresh(), this.grid ? SETTLE_MS : 0);
    });
    map.on('style.load', () => this.draw());
  }

  get active(): boolean {
    return this.on;
  }

  setOn(on: boolean): void {
    this.on = on;
    this.bar.hidden = !on;
    document.body.classList.toggle('weather-on', on);
    if (on) return void this.refresh();
    this.stop();
    window.clearTimeout(this.settle);
    this.request++;
    this.grid = null;
    for (const id of [this.rain.id, ARROWS]) if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(SOURCE)) this.map.removeSource(SOURCE);
  }

  private play(): void {
    this.playBtn.textContent = '❚❚';
    this.timer = window.setInterval(() => this.setHour((this.hour + 1) % (DAYS * 24)), 700);
  }

  private stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
    this.playBtn.textContent = '▶';
  }

  private setHour(i: number): void {
    this.hour = i;
    this.slider.value = String(i);
    this.draw();
  }

  private async refresh(): Promise<void> {
    if (!this.on) return;
    const c = this.map.getCenter();
    const cellM = cellSize(this.map.getZoom(), c.lat, this.map.getCanvas().clientWidth);
    if (this.grid && Date.now() - this.grid.at < CELL_TTL_MS && !needsGrid(this.grid, c.lng, c.lat, cellM)) return;
    const req = ++this.request;
    this.note.textContent = 'carico…';
    try {
      const { lng, lat, cells } = gridCells(c.lng, c.lat, GRID_N, cellM);
      const side = (GRID_N * cellM * HEIGHTS_SPAN) / Math.cos((c.lat * Math.PI) / 180);
      // Zoom del DEM con pixel circa pari al passo della griglia delle quote.
      const z = Math.max(8, Math.min(12, Math.round(Math.log2((40_075_016.7 * HEIGHTS_M) / (side * 256)))));
      const sample = heightSampler(this.hd(), z);
      const [mx, my] = lngLatTo3857(lng, lat);
      const heights = new Float32Array(HEIGHTS_M * HEIGHTS_M);
      for (let j = 0; j < HEIGHTS_M; j++)
        for (let i = 0; i < HEIGHTS_M; i++) heights[j * HEIGHTS_M + i] = await sample(mx - side / 2 + ((i + 0.5) / HEIGHTS_M) * side, my + side / 2 - ((j + 0.5) / HEIGHTS_M) * side);
      // Si chiedono solo le celle non già scaricate nell'ultima ora.
      const known = new Map(cells.flatMap((p) => { const d = this.cache.get(p.key); return d ? [[p.key, d] as const] : []; }));
      const missing = cells.filter((p) => !known.has(p.key));
      if (missing.length) {
        const points = await Promise.all(missing.map(async (p) => ({ lat: p.lat, lng: p.lng, elevation: await sample(...lngLatTo3857(p.lng, p.lat)) })));
        const got = await fetchForecast(points, GRID_VARS, DAYS);
        const entries = missing.map((p, i) => [p.key, got[i]] as [string, Hourly]);
        this.cache.put(entries);
        for (const [k, d] of entries) known.set(k, d);
      }
      if (req !== this.request) return;
      const data = cells.map((p) => known.get(p.key)!);
      this.grid = { lng, lat, cellM, at: Date.now(), centres: cells, data, heights, top: heights.reduce((a, b) => Math.max(a, b), 0) + 900 };
      // Prima volta: si parte dall'ora in corso nel luogo.
      if (!this.slider.dataset.started) {
        this.slider.dataset.started = '1';
        this.setHour(new Date().getHours());
      } else this.draw();
    } catch (e) {
      if (req !== this.request) return;
      this.note.textContent = 'non disponibile';
      this.notify(`Meteo sulla mappa non disponibile (${e instanceof Error ? e.message : String(e)}).`);
    }
  }

  private draw(): void {
    const g = this.grid;
    if (!this.on || !g) return;
    const i = this.hour;
    const n = GRID_N;
    const at = (d: Hourly, k: string): number => d.values[k]?.[i] ?? 0;
    const mmh = Float32Array.from(g.data, (d) => at(d, 'precipitation'));
    const field: RainField = { lng: g.lng, lat: g.lat, n, cellM: g.cellM, mmh, snow: Uint8Array.from(g.data, (d) => (at(d, 'snowfall') > 0 ? 1 : 0)), top: g.top, heights: g.heights, m: HEIGHTS_M };
    this.rain.setField(field);
    const wind: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: g.data.map((d, k) => ({
        type: 'Feature',
        // La direzione del vento è quella di provenienza: la freccia indica dove va.
        properties: { speed: at(d, 'wind_speed_10m'), to: (at(d, 'wind_direction_10m') + 180) % 360 },
        geometry: { type: 'Point', coordinates: [g.centres[k].lng, g.centres[k].lat] },
      })),
    };
    const t = g.data[0]?.time[i];
    this.label.textContent = t ? `${new Date(`${t.slice(0, 10)}T12:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' })} ${t.slice(11, 16)}` : '';
    const wet = mmh.filter((v) => v >= 0.1).length;
    this.note.textContent = `${wet ? `precipitazioni in ${wet} celle su ${n * n}` : 'asciutto qui'} · celle ${g.cellM / 1000} km`;
    try {
      const src = this.map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(wind);
      else this.map.addSource(SOURCE, { type: 'geojson', data: wind, attribution: OPEN_METEO_ATTRIBUTION });
      if (!this.map.hasImage(IMAGE)) this.map.addImage(IMAGE, arrowImage(), { sdf: true });
      if (!this.map.getLayer(this.rain.id)) this.map.addLayer(this.rain, this.beforeLayer());
      if (!this.map.getLayer(ARROWS))
        this.map.addLayer({
          id: ARROWS,
          type: 'symbol',
          source: SOURCE,
          layout: { 'icon-image': IMAGE, 'icon-rotate': ['get', 'to'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['get', 'speed'], 0, 0.45, 60, 1.1] },
          paint: { 'icon-color': ['interpolate', ['linear'], ['get', 'speed'], 0, '#ffffff', 20, '#ffd21f', 40, '#ff7a1f', 70, '#d61f4b'], 'icon-halo-color': '#1d2a36', 'icon-halo-width': 1.2 },
        });
      this.map.triggerRepaint();
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }
}
