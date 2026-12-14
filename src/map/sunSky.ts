/**
 * Il sole disegnato nel cielo: dove cade sullo schermo la direzione del sole (azimut da nord in senso orario, altezza
 * sull'orizzonte) vista dalla camera della mappa (direzione di vista = bearing, inclinazione = pitch dal nadir).
 * Funzione pura: niente MapLibre né DOM.
 */
export interface SunScreen {
  /** Il sole è davanti alla camera. */
  inFront: boolean;
  /** Pixel dal bordo sinistro e dall'alto (anche fuori dallo schermo). */
  x: number;
  y: number;
  /** Cade dentro lo schermo. */
  visible: boolean;
  /** Verso il sole sullo schermo (vettore unitario, y verso il basso): serve a indicarlo sul bordo quando non è inquadrato. */
  dx: number;
  dy: number;
}

export function projectSun(azimuth: number, altitude: number, bearing: number, pitch: number, fovDeg: number, width: number, height: number): SunScreen {
  const rad = Math.PI / 180;
  const az = azimuth * rad;
  const alt = altitude * rad;
  const b = bearing * rad;
  const p = pitch * rad;
  // Assi: x = est, y = nord, z = su.
  const d = [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt)];
  const fwd = [Math.sin(b) * Math.sin(p), Math.cos(b) * Math.sin(p), -Math.cos(p)];
  const right = [Math.cos(b), -Math.sin(b), 0];
  // su della camera = right × fwd
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const dot = (a: number[], c: number[]): number => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  const depth = dot(d, fwd);
  // Componenti sullo schermo della direzione del sole: valgono anche quando è dietro la camera (si gira da quella parte).
  let dx = dot(d, right);
  let dy = -dot(d, up);
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }
  if (depth <= 1e-6) return { inFront: false, x: NaN, y: NaN, visible: false, dx, dy };
  const f = height / 2 / Math.tan((fovDeg * rad) / 2);
  const x = width / 2 + (dot(d, right) / depth) * f;
  const y = height / 2 - (dot(d, up) / depth) * f;
  return { inFront: true, x, y, visible: x >= 0 && x <= width && y >= 0 && y <= height, dx, dy };
}

/** Margini (px) tra il bordo dello schermo e l'icona: a destra c'è la colonna dei pulsanti, in basso la fascia inferiore. */
export interface EdgeMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Punto sul bordo (rientrato dei margini) nella direzione `(dx, dy)` dal centro dello schermo. */
export function edgePoint(dx: number, dy: number, width: number, height: number, m: EdgeMargins): { x: number; y: number } {
  const cx = width / 2;
  const cy = height / 2;
  const kx = dx > 1e-9 ? (width - m.right - cx) / dx : dx < -1e-9 ? (m.left - cx) / dx : Infinity;
  const ky = dy > 1e-9 ? (height - m.bottom - cy) / dy : dy < -1e-9 ? (m.top - cy) / dy : Infinity;
  const k = Math.min(kx, ky);
  return { x: cx + dx * k, y: cy + dy * k };
}

export interface SunMarker {
  x: number;
  y: number;
  /** Il sole è fuori dall'area utile: il segno sta sul suo limite e punta verso di lui. */
  clamped: boolean;
  /** Verso della freccia (radianti, 0 = destra, y verso il basso: −π/2 = in su). */
  angle: number;
}

/**
 * Dove mettere il segno del sole. Se è davanti alla camera si limitano x e y, ciascuna per conto suo, all'area utile:
 * uscendo dall'alto il segno resta sulla verticale del sole e scorre lungo il bordo, e la freccia punta in su.
 * Così passare da dentro a fuori non fa saltare il segno. Dietro la camera non c'è una verticale: vale la direzione.
 */
export function sunMarker(s: SunScreen, width: number, height: number, m: EdgeMargins): SunMarker {
  if (!s.inFront) {
    const e = edgePoint(s.dx, s.dy, width, height, m);
    return { ...e, clamped: true, angle: Math.atan2(s.dy, s.dx) };
  }
  const x = Math.min(Math.max(s.x, m.left), width - m.right);
  const y = Math.min(Math.max(s.y, m.top), height - m.bottom);
  const ex = s.x - x;
  const ey = s.y - y;
  const clamped = Math.hypot(ex, ey) > 1;
  return { x, y, clamped, angle: clamped ? Math.atan2(ey, ex) : 0 };
}
