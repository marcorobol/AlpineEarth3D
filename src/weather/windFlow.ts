/**
 * Il vento come scie che scorrono: particelle su una tela sopra la mappa, colorate per intensità. Quando la vista è ferma
 * si calcola una volta come si muove il vento sullo schermo (prospettiva e rilievo compresi), poi si anima solo in
 * pixel. Mentre la mappa si muove la tela resta vuota. Le scie passano sopra tutto, anche davanti ai rilievi.
 */
import type * as maplibregl from 'maplibre-gl';
import type { Rgb } from './views';

/** Vento in un punto: componenti verso est e nord (m/s, direzione) e intensità da colorare (km/h); null senza dati. */
export type WindSample = (lat: number, lng: number) => { u: number; v: number; kmh: number } | null;

/** Passo (pixel) della griglia su cui si calcola il moto sullo schermo. */
const STEP = 28;
/** Una particella ogni tanti pixel quadrati, e al più tante. */
const AREA = 300;
const MAX_PARTICLES = 2500;
/** Fotogrammi al secondo: metà di quelli dello schermo, per consumare meno. */
const FPS = 30;

/** Pixel al secondo per un vento di `kmh`: molto più veloce del vero, per vederlo. */
export const pixelSpeed = (kmh: number): number => (kmh < 1 ? 0 : Math.min(120, 10 + kmh * 1.4));

/** Fascia di colore di un'intensità: l'ultima soglia superata. */
export function band(kmh: number, breaks: readonly number[]): number {
  let k = 0;
  while (k + 1 < breaks.length && kmh >= breaks[k + 1]) k++;
  return k;
}

interface Particle {
  x: number;
  y: number;
  /** Fotogrammi che restano. */
  life: number;
}

export class WindFlow {
  private canvas: HTMLCanvasElement | null = null;
  private field: { sample: WindSample; breaks: readonly number[]; colors: readonly Rgb[] } | null = null;
  /** Per nodo: velocità sullo schermo (px/s) e fascia di colore; NaN dove non c'è (cielo, senza dati). */
  private nodes = new Float32Array(0);
  private columns = 0;
  private rows = 0;
  private particles: Particle[] = [];
  private frame = 0;
  private last = 0;

  constructor(private readonly map: maplibregl.Map) {
    map.on('movestart', () => this.pause());
    map.on('moveend', () => this.restart());
    map.on('resize', () => this.restart());
  }

  show(sample: WindSample, breaks: readonly number[], colors: readonly Rgb[]): void {
    const running = this.field !== null && this.frame !== 0;
    this.field = { sample, breaks, colors };
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'wind-flow';
      this.map.getCanvasContainer().append(this.canvas);
    }
    // Cambiando ora le particelle continuano da dove sono, con il vento nuovo.
    if (running) this.measure();
    else this.restart();
  }

  hide(): void {
    this.pause();
    this.field = null;
    this.canvas?.remove();
    this.canvas = null;
  }

  private pause(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const c = this.canvas;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }

  private restart(): void {
    const c = this.canvas;
    if (!c || !this.field) return;
    this.pause();
    const { clientWidth: width, clientHeight: height } = this.map.getCanvasContainer().parentElement!;
    const ratio = Math.min(2, devicePixelRatio || 1);
    c.width = width * ratio;
    c.height = height * ratio;
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
    c.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.columns = Math.ceil(width / STEP) + 1;
    this.rows = Math.ceil(height / STEP) + 1;
    this.measure();
    this.particles = Array.from({ length: Math.min(MAX_PARTICLES, Math.round((width * height) / AREA)) }, () => this.spawn({ x: 0, y: 0, life: 0 }));
    // Chi ha chiesto meno animazioni vede le scie ferme.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return this.still();
    const tick = (now: number): void => {
      this.frame = requestAnimationFrame(tick);
      if (now - this.last < 1000 / FPS - 2) return;
      const dt = Math.min(0.1, (now - this.last) / 1000 || 1 / FPS);
      this.last = now;
      this.draw(dt);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Il moto sullo schermo ai nodi: si proietta un breve spostamento del vento sul terreno. */
  private measure(): void {
    const f = this.field!;
    this.nodes = new Float32Array(this.columns * this.rows * 3).fill(NaN);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.columns; i++) {
        const at: [number, number] = [i * STEP, j * STEP];
        const ll = this.map.unproject(at);
        const back = this.map.project(ll);
        // Nel cielo, sopra l'orizzonte, il punto non torna dov'era.
        if (Math.hypot(back.x - at[0], back.y - at[1]) > 6) continue;
        const w = f.sample(ll.lat, ll.lng);
        if (!w) continue;
        const norm = Math.hypot(w.u, w.v);
        const k = (j * this.columns + i) * 3;
        this.nodes[k + 2] = band(w.kmh, f.breaks);
        this.nodes[k] = this.nodes[k + 1] = 0;
        if (norm < 1e-3) continue;
        // Spostamento lungo quanto 20 px visti dall'alto: la lunghezza sullo schermo dice lo scorcio della prospettiva.
        const metres = (20 * 78_271.5 * Math.cos((ll.lat * Math.PI) / 180)) / 2 ** this.map.getZoom();
        const to = this.map.project([ll.lng + ((w.u / norm) * metres) / (111_320 * Math.cos((ll.lat * Math.PI) / 180)), ll.lat + ((w.v / norm) * metres) / 111_320]);
        const dx = to.x - back.x;
        const dy = to.y - back.y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const speed = pixelSpeed(w.kmh) * Math.min(1.5, Math.max(0.3, length / 20));
        this.nodes[k] = (dx / length) * speed;
        this.nodes[k + 1] = (dy / length) * speed;
      }
    }
  }

  private spawn(p: Particle): Particle {
    p.x = Math.random() * (this.columns - 1) * STEP;
    p.y = Math.random() * (this.rows - 1) * STEP;
    p.life = 20 + Math.floor(Math.random() * 60);
    return p;
  }

  /** Velocità (px/s) e fascia in un punto, sfumate tra i nodi; null fuori dai dati. */
  private at(x: number, y: number): [number, number, number] | null {
    const i = Math.floor(x / STEP);
    const j = Math.floor(y / STEP);
    if (i < 0 || j < 0 || i + 1 >= this.columns || j + 1 >= this.rows) return null;
    const fx = x / STEP - i;
    const fy = y / STEP - j;
    const n = this.nodes;
    const a = (j * this.columns + i) * 3;
    const c = a + this.columns * 3;
    const mix = (o: number): number => (n[a + o] * (1 - fx) + n[a + 3 + o] * fx) * (1 - fy) + (n[c + o] * (1 - fx) + n[c + 3 + o] * fx) * fy;
    const u = mix(0);
    return Number.isNaN(u) ? null : [u, mix(1), Math.round(mix(2))];
  }

  private draw(dt: number): void {
    const ctx = this.canvas!.getContext('2d')!;
    const width = (this.columns - 1) * STEP;
    const height = (this.rows - 1) * STEP;
    // Le scie di prima sbiadiscono, senza coprire la mappa.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    const paths = this.field!.colors.map(() => new Path2D());
    for (const p of this.particles) {
      const w = this.at(p.x, p.y);
      if (!w || p.life-- <= 0) {
        this.spawn(p);
        continue;
      }
      const x = p.x + w[0] * dt;
      const y = p.y + w[1] * dt;
      paths[w[2]].moveTo(p.x, p.y);
      paths[w[2]].lineTo(x, y);
      p.x = x;
      p.y = y;
    }
    this.stroke(ctx, paths);
  }

  /** Senza animazione: un trattino per particella, lungo quanto il moto di un quarto di secondo. */
  private still(): void {
    const ctx = this.canvas!.getContext('2d')!;
    const paths = this.field!.colors.map(() => new Path2D());
    this.particles.forEach((p, k) => {
      const w = k % 3 ? null : this.at(p.x, p.y);
      if (!w) return;
      paths[w[2]].moveTo(p.x, p.y);
      paths[w[2]].lineTo(p.x + w[0] * 0.25, p.y + w[1] * 0.25);
    });
    this.stroke(ctx, paths);
  }

  private stroke(ctx: CanvasRenderingContext2D, paths: Path2D[]): void {
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    paths.forEach((path, k) => {
      ctx.strokeStyle = `rgb(${this.field!.colors[k].join(', ')})`;
      ctx.stroke(path);
    });
  }
}
