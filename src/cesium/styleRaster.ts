import { featureFilter, latest, normalizePropertyExpression, type FilterSpecification, type LayerSpecification, type StylePropertyExpression } from '@maplibre/maplibre-gl-style-spec';
import type { DecodedTile, TileFeature, VectorSource } from './vectorSource';

/** Lato in pixel delle tessere disegnate: come i 512 px logici di una tessera MapLibre, così lo zoom coincide con il livello. */
export const STYLE_TILE_PX = 512;

type Evaluator = (zoom: number, f: TileFeature) => unknown;

const compile = (value: unknown, spec: unknown, rootKey: string): Evaluator => {
  const expr: StylePropertyExpression = normalizePropertyExpression(value as never, rootKey, spec as never);
  return (zoom, f) => expr.evaluate({ zoom }, { type: f.type, properties: f.properties, id: f.id } as never);
};

interface CompiledLine {
  id: string;
  source: string;
  sourceLayer: string;
  minzoom: number;
  maxzoom: number;
  filter: (zoom: number, f: TileFeature, z: number, x: number, y: number) => boolean;
  color: Evaluator;
  width: Evaluator;
  opacity: Evaluator;
  dash: Evaluator | null;
  cap: CanvasLineCap;
  join: CanvasLineJoin;
}

/**
 * Compila gli strati a linea di uno stile MapLibre (filtri ed espressioni di colore, larghezza, opacità, tratteggio)
 * per disegnarli su canvas: gli stessi `LayerSpecification` di `trails.ts` e `osmTrails.ts`, senza duplicare lo stile.
 * Gli strati nascosti (`visibility: none`) e quelli che non sono linee si saltano.
 */
export function compileLineLayers(layers: LayerSpecification[]): CompiledLine[] {
  const out: CompiledLine[] = [];
  for (const l of layers) {
    if (l.type !== 'line' || !('source' in l) || !l.source) continue;
    const paint = (l.paint ?? {}) as Record<string, unknown>;
    const layout = (l.layout ?? {}) as Record<string, unknown>;
    const spec = latest.paint_line as unknown as Record<string, unknown>;
    const f = featureFilter(l.filter as FilterSpecification | undefined, `layers.${l.id}.filter`);
    out.push({
      id: l.id,
      source: l.source,
      sourceLayer: l['source-layer'] ?? '',
      minzoom: l.minzoom ?? 0,
      maxzoom: l.maxzoom ?? 24,
      filter: (zoom, feat, z, x, y) => f.filter({ zoom }, { type: feat.type, properties: feat.properties, id: feat.id, geometry: feat.geometry } as never, { z, x, y } as never),
      color: compile(paint['line-color'] ?? '#000000', spec['line-color'], `layers.${l.id}.paint.line-color`),
      width: compile(paint['line-width'] ?? 1, spec['line-width'], `layers.${l.id}.paint.line-width`),
      opacity: compile(paint['line-opacity'] ?? 1, spec['line-opacity'], `layers.${l.id}.paint.line-opacity`),
      dash: paint['line-dasharray'] ? compile(paint['line-dasharray'], spec['line-dasharray'], `layers.${l.id}.paint.line-dasharray`) : null,
      cap: (layout['line-cap'] as CanvasLineCap) ?? 'butt',
      join: (layout['line-join'] as CanvasLineJoin) ?? 'miter',
    });
  }
  return out;
}

const colorString = (c: unknown): string => (c && typeof (c as { toString(): string }).toString === 'function' ? String(c) : '#000');

/**
 * Disegna una tessera `z/x/y` degli strati a linea. `sources`: tessere già caricate per id di sorgente. Lo zoom degli
 * stili è il livello della tessera.
 */
export interface SourceTile {
  tile: DecodedTile | null;
  /** Livelli di ingrandimento (la sorgente non ha lo zoom richiesto) e posizione della tessera richiesta dentro la sua madre, in tessere figlie. */
  dz: number;
  cx: number;
  cy: number;
}

export function drawLineTile(layers: CompiledLine[], tiles: Map<string, SourceTile>, z: number, x: number, y: number, size = STYLE_TILE_PX): OffscreenCanvas {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  for (const l of layers) {
    if (z < l.minzoom || z > l.maxzoom) continue;
    const st = tiles.get(l.source);
    const tile = st?.tile;
    const feats = tile?.layers.get(l.sourceLayer);
    if (!st || !tile || !feats) continue;
    const scale = 2 ** st.dz;
    const k = (size / tile.extent) * scale;
    const ox = st.cx * size;
    const oy = st.cy * size;
    for (const f of feats) {
      if (f.type !== 2 || !l.filter(z, f, z, x, y)) continue;
      const w = Number(l.width(z, f));
      const alpha = Number(l.opacity(z, f));
      if (!(w > 0) || !(alpha > 0)) continue;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.strokeStyle = colorString(l.color(z, f));
      ctx.lineWidth = w * (size / STYLE_TILE_PX);
      ctx.lineCap = l.cap;
      ctx.lineJoin = l.join;
      const dash = l.dash?.(z, f) as number[] | undefined;
      ctx.setLineDash(dash ? dash.map((d) => d * w * (size / STYLE_TILE_PX)) : []);
      ctx.beginPath();
      for (const ring of f.geometry) {
        ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * k - ox, p.y * k - oy) : ctx.lineTo(p.x * k - ox, p.y * k - oy)));
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return canvas;
}

/** Livello massimo utile: oltre, la tessera di sorgente più fine si ingrandisce e basta. */
export const maxLevelOf = (sources: Map<string, VectorSource>): number => Math.min(...[...sources.values()].map((s) => s.maxzoom));
