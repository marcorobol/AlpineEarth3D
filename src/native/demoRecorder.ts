/**
 * Registrazione finta per rifinire il pannello nel browser (solo server di sviluppo, `?registra`): un percorso
 * inventato attorno al centro della vista. La diretta usa il Worker vero, così il link si può provare.
 */
import type * as maplibregl from 'maplibre-gl';
import type { LivePoint } from '../live/track';
import type { RecorderPlugin } from './recorder';

export function demoRecorder(map: maplibregl.Map): RecorderPlugin {
  let points: LivePoint[] = [];
  let recording = false;
  let paused = false;
  let brk = false;
  let sent = 0;
  let upload = { url: '', key: '' };
  let timer = 0;
  const step = (): void => {
    const c = map.getCenter();
    const last = points.at(-1);
    const k = points.length;
    const [lat, lng] = last ? [last[1], last[2]] : [c.lat, c.lng];
    if (paused) return;
    const point: LivePoint = [Date.now(), lat + 0.00018 * Math.cos(k / 14), lng + 0.00026 * Math.sin(k / 9), 1500 + k * 2];
    if (brk) point[4] = 1;
    points.push(point);
    brk = false;
  };
  const send = async (): Promise<void> => {
    if (!upload.url || sent >= points.length) return;
    const batch = points.slice(sent, sent + 500);
    const res = await fetch(upload.url, { method: 'POST', headers: { Authorization: `Bearer ${upload.key}` }, body: JSON.stringify(batch) }).catch(() => null);
    if (res?.ok) sent += batch.length;
  };
  return {
    start: async () => {
      points = [];
      sent = 0;
      upload = { url: '', key: '' };
      recording = true;
      paused = false;
      step();
      timer = window.setInterval(() => {
        step();
        if (points.length % 5 === 0) void send();
      }, 1000);
    },
    live: async (o) => {
      upload = o;
      sent = 0;
      await send();
    },
    stop: async () => {
      clearInterval(timer);
      recording = false;
      await send();
    },
    pause: async () => void (paused = true),
    resume: async () => {
      paused = false;
      brk = true;
    },
    status: async () => ({ recording, paused, sent, points: [...points], batteryStart: 85, battery: 85 - Math.floor(points.length / 10) }),
  };
}
