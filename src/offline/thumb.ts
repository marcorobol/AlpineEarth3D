/**
 * Anteprima di un'area salvata da un percorso: un ritaglio della mappa com'è a schermo (foto o cartina, col rilievo)
 * e la traccia ridisegnata sopra, perché resti visibile anche in piccolo.
 */
import type * as maplibregl from 'maplibre-gl';

const W = 192;
const H = 132;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ritaglio 192:132 attorno ai punti (pixel dello schermo), con un margine, tenuto dentro la mappa (`width`×`height`). */
export function cropAround(points: { x: number; y: number }[], width: number, height: number): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);
  const w = Math.min(Math.max(bw * 1.25, bh * 1.25 * (W / H), W), width, height * (W / H));
  const h = w * (H / W);
  const clamp = (v: number, max: number): number => Math.max(0, Math.min(max, v));
  return { x: clamp((Math.min(...xs) + Math.max(...xs)) / 2 - w / 2, width - w), y: clamp((Math.min(...ys) + Math.max(...ys)) / 2 - h / 2, height - h), w, h };
}

const once = (map: maplibregl.Map, event: 'idle' | 'render', ms: number, run: () => void = () => undefined): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      map.off(event, done);
      run();
      resolve();
    };
    const timer = setTimeout(done, ms);
    map.on(event, done);
  });

/** JPEG in data URL, o null se non riesce. Se il percorso non è tutto a schermo (o è minuscolo) la mappa lo inquadra. */
export async function routeSnapshot(map: maplibregl.Map, coords: [number, number][]): Promise<string | null> {
  const canvas = map.getCanvas();
  const project = () => coords.map((c) => map.project(c));
  let points = project();
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const inside = points.every((p) => p.x >= 0 && p.y >= 0 && p.x <= canvas.clientWidth && p.y <= canvas.clientHeight);
  if (!inside || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 100) {
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 40, pitch: Math.min(map.getPitch(), 50), bearing: map.getBearing(), duration: 0 });
    await once(map, 'idle', 8000);
  }
  // La tela WebGL si legge solo subito dopo un disegno.
  let url: string | null = null;
  const grabbed = once(map, 'render', 2000, () => {
    try {
      points = project();
      const r = cropAround(points, canvas.clientWidth, canvas.clientHeight);
      const k = canvas.width / canvas.clientWidth;
      const c = document.createElement('canvas');
      [c.width, c.height] = [W, H];
      const g = c.getContext('2d')!;
      g.drawImage(canvas, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, W, H);
      g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](((p.x - r.x) / r.w) * W, ((p.y - r.y) / r.h) * H));
      for (const [color, width] of [['#1b1b1b', 8], ['#ffd23f', 4]] as const) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke();
      }
      url = c.toDataURL('image/jpeg', 0.75);
    } catch {
      // Tela non leggibile: resta il disegno della traccia.
    }
  });
  map.triggerRepaint();
  await grabbed;
  return url;
}
