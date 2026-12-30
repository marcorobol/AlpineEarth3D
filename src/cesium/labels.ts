import { featureFilter, latest, normalizePropertyExpression, type FilterSpecification, type LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { Cartesian2, Cartesian3, Cartographic, Color, HorizontalOrigin, LabelCollection, LabelStyle, Math as CMath, PointPrimitiveCollection, Rectangle, SceneTransforms, VerticalOrigin, type Scene } from 'cesium';
import { labelLayers, LABELS_SOURCE_ID } from '../map/labels';
import { tileBounds3857, m3857ToLngLat } from '../lib/mercator';
import type { NamedPoint } from '../map/locality';
import { maplibreZoom } from './camera';
import { openFreeMapSource } from './trails';
import type { DecodedTile, TileFeature } from './vectorSource';

/** Livello delle tessere da cui si leggono i nomi: contiene cime (da z9), rifugi e località. */
const LABEL_TILE_Z = 12;
const MAX_TILES = 12;
const MAX_LABELS = 140;
/** Altezza sopra il suolo (m): il testo non affonda nel rilievo. */
const LIFT_M = 12;

interface Candidate {
  lng: number;
  lat: number;
  ele: number | undefined;
  text: string;
  size: number;
  color: Color;
  halo: Color;
  haloWidth: number;
  minzoom: number;
  sort: number;
  kind: 'label' | 'dot';
}

interface Rule {
  layer: string;
  kind: 'label' | 'dot';
  sourceLayer: string;
  minzoom: number;
  filter: (f: TileFeature, z: number, x: number, y: number) => boolean;
  text: (f: TileFeature) => string;
  size: (f: TileFeature) => number;
  color: (f: TileFeature) => Color;
  halo: (f: TileFeature) => Color;
  haloWidth: (f: TileFeature) => number;
  sort: (f: TileFeature) => number;
}

const cssColor = (v: unknown, fallback: string): Color => {
  const s = v ? String(v) : fallback;
  return Color.fromCssColorString(s) ?? Color.fromCssColorString(fallback);
};

/** Regole di disegno dalle stesse definizioni dei nomi di MapLibre (`labelLayers`): solo gli strati a punto. */
export function compileLabelRules(layers: LayerSpecification[]): Rule[] {
  const rules: Rule[] = [];
  const ev = (value: unknown, spec: unknown, key: string) => {
    const e = normalizePropertyExpression(value as never, key, spec as never);
    return (f: TileFeature, zoom = 14): unknown => e.evaluate({ zoom }, { type: f.type, properties: f.properties, id: f.id } as never);
  };
  for (const l of layers) {
    if (!('source' in l) || l.source !== LABELS_SOURCE_ID || l['source-layer'] === undefined) continue;
    // I nomi degli stati sono per le viste da molto lontano, che qui non hanno un limite di zoom.
    if (l.id === 'label-country') continue;
    const layout = (l.layout ?? {}) as Record<string, unknown>;
    const paint = (l.paint ?? {}) as Record<string, unknown>;
    if (l.type === 'symbol' && layout['symbol-placement'] === 'line') continue; // nomi lungo le linee: non ancora
    const filt = featureFilter(l.filter as FilterSpecification | undefined, `layers.${l.id}.filter`);
    const base = { layer: l.id, sourceLayer: l['source-layer'], minzoom: l.minzoom ?? 0, filter: (f: TileFeature, z: number, x: number, y: number) => filt.filter({ zoom: 14 }, { type: f.type, properties: f.properties, id: f.id, geometry: f.geometry } as never, { z, x, y } as never) };
    if (l.type === 'symbol' && layout['text-field'] !== undefined && layout['visibility'] !== 'none') {
      const text = ev(layout['text-field'], (latest.layout_symbol as Record<string, unknown>)['text-field'], `${l.id}.text-field`);
      const size = ev(layout['text-size'] ?? 16, (latest.layout_symbol as Record<string, unknown>)['text-size'], `${l.id}.text-size`);
      const sortKey = layout['symbol-sort-key'] === undefined ? null : ev(layout['symbol-sort-key'], (latest.layout_symbol as Record<string, unknown>)['symbol-sort-key'], `${l.id}.sort`);
      const color = ev(paint['text-color'] ?? '#000000', (latest.paint_symbol as Record<string, unknown>)['text-color'], `${l.id}.text-color`);
      const halo = ev(paint['text-halo-color'] ?? 'rgba(0,0,0,0)', (latest.paint_symbol as Record<string, unknown>)['text-halo-color'], `${l.id}.halo`);
      const haloW = ev(paint['text-halo-width'] ?? 0, (latest.paint_symbol as Record<string, unknown>)['text-halo-width'], `${l.id}.halo-width`);
      rules.push({
        ...base,
        kind: 'label',
        text: (f) => {
          const v = text(f) as { toString(): string } | string | null;
          const s = v === null || v === undefined ? '' : typeof v === 'string' ? v : v.toString();
          // Qui l'icona delle cime non si disegna: il triangolo torna nel testo, su una riga sua.
          return l.id === 'label-peak' && s && f.properties.class !== 'saddle' ? `▲\n${s}` : s;
        },
        size: (f) => Number(size(f)) || 12,
        color: (f) => cssColor(color(f), '#ffffff'),
        halo: (f) => cssColor(halo(f), 'rgba(20,26,32,0.85)'),
        haloWidth: (f) => Number(haloW(f)) || 0,
        sort: (f) => (sortKey ? Number(sortKey(f)) || 0 : 0),
      });
    } else if (l.type === 'symbol' && layout['icon-image'] !== undefined) {
      // Icone (rifugi): un punto arancione.
      rules.push({ ...base, kind: 'dot', text: () => '', size: () => 5, color: () => Color.fromCssColorString('#e8833a'), halo: () => Color.WHITE, haloWidth: () => 1, sort: () => 0 });
    }
  }
  return rules;
}

const lineCount = (s: string): number => s.split('\n').length;
const widest = (s: string): number => Math.max(...s.split('\n').map((l) => l.length));

/**
 * Nomi (cime con quota, rifugi, località, laghi) per la vista Cesium: gli stessi strati e filtri di `labelLayers`
 * (OpenFreeMap), disegnati come etichette Cesium con un controllo di sovrapposizione sullo schermo (priorità: le
 * quote più alte). Nomi lungo le linee (strade, fiumi, creste) non ancora.
 */
export class CesiumLabels {
  private readonly rules = compileLabelRules(labelLayers(true));
  private readonly labels: LabelCollection;
  private readonly dots: PointPrimitiveCollection;
  private readonly tiles = new Map<string, Candidate[] | 'loading'>();
  /** Località e cime delle tessere caricate (per il titolo del luogo, come `namedPointsInView` di MapLibre). */
  private readonly named = new Map<string, NamedPoint[]>();
  private on = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;

  constructor(private readonly scene: Scene) {
    this.labels = scene.primitives.add(new LabelCollection({ scene })) as LabelCollection;
    this.dots = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
    const refresh = (): void => this.schedule();
    scene.camera.moveEnd.addEventListener(refresh);
    scene.camera.changed.addEventListener(refresh);
    scene.globe.tileLoadProgressEvent.addEventListener((n) => {
      if (n === 0) refresh();
    });
  }

  /** Località e cime con nome delle tessere già caricate (richiede i nomi accesi o `ensureLoaded`). */
  namedPoints(): NamedPoint[] {
    return [...this.named.values()].flat();
  }

  /** Carica le tessere della vista anche a nomi spenti (il titolo del luogo ne ha bisogno). */
  async ensureLoaded(): Promise<void> {
    await this.refresh(true);
  }

  setVisible(on: boolean): void {
    this.on = on;
    this.labels.show = on;
    this.dots.show = on;
    if (on) this.schedule();
  }

  private schedule(): void {
    if (!this.on || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.refresh();
    }, 250);
  }

  private viewZoom(): number {
    const c = this.scene.canvas;
    const ray = this.scene.camera.getPickRay(new Cartesian2(c.clientWidth / 2, c.clientHeight / 2));
    const p = ray && this.scene.globe.pick(ray, this.scene);
    if (!p) return 10;
    const carto = Cartographic.fromCartesian(p);
    return maplibreZoom(Cartesian3.distance(this.scene.camera.positionWC, p), CMath.toDegrees(carto.latitude), c.clientHeight);
  }

  /** Tessere del livello dei nomi che coprono il rettangolo visibile, le più vicine al centro per prime. */
  private visibleTiles(): { x: number; y: number }[] {
    const cam = this.scene.camera;
    const rect = cam.computeViewRectangle(this.scene.globe.ellipsoid) ?? Rectangle.fromDegrees(10, 45, 12, 47);
    const n = 2 ** LABEL_TILE_Z;
    const tx = (lng: number): number => Math.floor(((lng + 180) / 360) * n);
    const ty = (lat: number): number => {
      const s = Math.sin((lat * Math.PI) / 180);
      return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n);
    };
    const w = CMath.toDegrees(rect.west);
    const e = CMath.toDegrees(rect.east);
    const nLat = CMath.toDegrees(rect.north);
    const sLat = CMath.toDegrees(rect.south);
    const cx = (tx(w) + tx(e)) / 2;
    const cy = (ty(nLat) + ty(sLat)) / 2;
    const out: { x: number; y: number }[] = [];
    for (let x = tx(w); x <= tx(e); x++) for (let y = ty(nLat); y <= ty(sLat); y++) out.push({ x, y });
    return out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, MAX_TILES);
  }

  private async loadTile(x: number, y: number): Promise<Candidate[]> {
    const src = await openFreeMapSource();
    const tile: DecodedTile | null = await src.tile(LABEL_TILE_Z, x, y).catch(() => null);
    const out: Candidate[] = [];
    if (!tile) return out;
    const b = tileBounds3857(LABEL_TILE_Z, x, y);
    const points: NamedPoint[] = [];
    for (const sourceLayer of ['place', 'mountain_peak']) {
      for (const f of tile.layers.get(sourceLayer) ?? []) {
        const p = f.type === 1 ? f.geometry[0]?.[0] : undefined;
        const name = (f.properties['name:it'] ?? f.properties.name) as string | undefined;
        if (!p || !name) continue;
        const [lng, lat] = m3857ToLngLat(b.minX + (p.x / tile.extent) * (b.maxX - b.minX), b.maxY - (p.y / tile.extent) * (b.maxY - b.minY));
        const ele = Number(f.properties.ele);
        points.push({ name, kind: String(f.properties.class ?? ''), lng, lat, ele: Number.isFinite(ele) ? ele : undefined });
      }
    }
    this.named.set(`${x}/${y}`, points);
    for (const rule of this.rules) {
      for (const f of tile.layers.get(rule.sourceLayer) ?? []) {
        if (f.type !== 1 || !f.geometry[0]?.[0] || !rule.filter(f, LABEL_TILE_Z, x, y)) continue;
        const text = rule.kind === 'label' ? rule.text(f) : '';
        if (rule.kind === 'label' && !text) continue;
        const p = f.geometry[0][0];
        const [lng, lat] = m3857ToLngLat(b.minX + (p.x / tile.extent) * (b.maxX - b.minX), b.maxY - (p.y / tile.extent) * (b.maxY - b.minY));
        const ele = Number(f.properties.ele);
        out.push({ lng, lat, ele: Number.isFinite(ele) ? ele : undefined, text, size: rule.size(f), color: rule.color(f), halo: rule.halo(f), haloWidth: rule.haloWidth(f), minzoom: rule.minzoom, sort: rule.sort(f), kind: rule.kind });
      }
    }
    return out;
  }

  private async refresh(force = false): Promise<void> {
    if ((!this.on && !force) || this.busy) return;
    this.busy = true;
    try {
      const wanted = this.visibleTiles();
      await Promise.all(
        wanted.map(async ({ x, y }) => {
          const key = `${x}/${y}`;
          if (this.tiles.has(key)) return;
          this.tiles.set(key, 'loading');
          this.tiles.set(key, await this.loadTile(x, y));
        }),
      );
      if (this.on) this.draw(wanted);
    } finally {
      this.busy = false;
    }
  }

  private draw(wanted: { x: number; y: number }[]): void {
    const scene = this.scene;
    const zoom = this.viewZoom();
    const w = scene.canvas.clientWidth;
    const h = scene.canvas.clientHeight;
    const cands: { c: Candidate; pos: Cartesian3 }[] = [];
    for (const { x, y } of wanted) {
      const list = this.tiles.get(`${x}/${y}`);
      if (!list || list === 'loading') continue;
      for (const c of list) {
        if (zoom < c.minzoom) continue;
        const ground = scene.globe.getHeight(Cartographic.fromDegrees(c.lng, c.lat));
        const height = (ground ?? c.ele ?? 0) + LIFT_M;
        cands.push({ c, pos: Cartesian3.fromDegrees(c.lng, c.lat, c.kind === 'dot' ? height - LIFT_M + 2 : height) });
      }
    }
    cands.sort((a, b) => a.c.sort - b.c.sort);
    this.labels.removeAll();
    this.dots.removeAll();
    const boxes: [number, number, number, number][] = [];
    const scratch = new Cartesian2();
    let shown = 0;
    for (const { c, pos } of cands) {
      const win = SceneTransforms.worldToWindowCoordinates(scene, pos, scratch);
      if (!win || win.x < -40 || win.y < -40 || win.x > w + 40 || win.y > h + 40) continue;
      if (c.kind === 'dot') {
        this.dots.add({ position: pos, pixelSize: 7, color: c.color, outlineColor: c.halo, outlineWidth: 1.5, disableDepthTestDistance: 0 });
        continue;
      }
      if (shown >= MAX_LABELS) break;
      const bw = widest(c.text) * c.size * 0.58 + 10;
      const bh = lineCount(c.text) * c.size * 1.25 + 6;
      const box: [number, number, number, number] = [win.x - bw / 2, win.y - bh, win.x + bw / 2, win.y];
      if (boxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
      boxes.push(box);
      shown++;
      this.labels.add({
        position: pos,
        text: c.text,
        font: `${c.size >= 14 || c.sort < 0 ? 600 : 500} ${Math.round(c.size)}px "Instrument Sans Variable", "Instrument Sans", sans-serif`,
        fillColor: c.color,
        outlineColor: c.halo,
        outlineWidth: Math.max(2, c.haloWidth * 2),
        style: LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: VerticalOrigin.BOTTOM,
        horizontalOrigin: HorizontalOrigin.CENTER,
        disableDepthTestDistance: 0,
      });
    }
  }
}
