import type * as maplibregl from 'maplibre-gl';

const MAX_WIDTH = 1600;
const FONT_PX = 13;

/**
 * Immagine della vista da allegare al link condiviso: il canvas della mappa (terreno, strati, tracce, nomi) con le
 * attribuzioni scritte in basso (richieste dalle licenze anche sulle immagini). Senza segnaposto e pulsanti HTML.
 * null se il browser non la produce in tempo: si condivide solo il link.
 */
export function snapshot(
  map: maplibregl.Map,
  credits: string,
  /** Disegna sopra la mappa ciò che sullo schermo è HTML (segnaposto, riquadro), in pixel CSS. */
  overlay?: (g: CanvasRenderingContext2D, width: number, height: number) => void,
  timeoutMs = 1500,
): Promise<File | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    const done = (f: File | null): void => {
      clearTimeout(timer);
      resolve(f);
    };
    // Il canvas WebGL si può leggere solo subito dopo il disegno, senza preserveDrawingBuffer.
    void map.once('render', () => {
      try {
        const src = map.getCanvas();
        const scale = Math.min(1, MAX_WIDTH / src.width);
        const out = document.createElement('canvas');
        out.width = Math.round(src.width * scale);
        out.height = Math.round(src.height * scale);
        const g = out.getContext('2d')!;
        g.drawImage(src, 0, 0, out.width, out.height);
        if (overlay) {
          const k = out.width / src.clientWidth;
          g.save();
          g.scale(k, k);
          overlay(g, src.clientWidth, src.clientHeight);
          g.restore();
        }
        g.font = `${FONT_PX}px system-ui, sans-serif`;
        const lines = wrap(credits, out.width - 16, (t) => g.measureText(t).width);
        const h = lines.length * (FONT_PX + 3) + 8;
        g.fillStyle = 'rgba(240, 243, 246, 0.82)';
        g.fillRect(0, out.height - h, out.width, h);
        g.fillStyle = '#1d2a36';
        lines.forEach((l, i) => g.fillText(l, 8, out.height - h + (i + 1) * (FONT_PX + 3)));
        out.toBlob((b) => done(b ? new File([b], 'alpine-earth-3d.jpg', { type: 'image/jpeg' }) : null), 'image/jpeg', 0.85);
      } catch {
        done(null);
      }
    });
    map.triggerRepaint();
  });
}

/** A capo per parole. */
export function wrap(text: string, width: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && measure(next) > width) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}
