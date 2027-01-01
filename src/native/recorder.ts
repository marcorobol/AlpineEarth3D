/**
 * Registrazione nell'app Android (android/…/RecorderService.java): il tasto «Registra», la traccia sulla mappa mentre
 * cresce e, alla fine, il salvataggio in «Le mie attività». Nel browser non compare.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type * as maplibregl from 'maplibre-gl';
import { drawTrack } from '../live/draw';
import { LIVE_KEY } from '../live/panel';
import { lengthKm, segments, type LivePoint } from '../live/track';
import { h } from '../ui/dom';

interface RecorderPlugin {
  start(o: { url: string; key: string }): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<{ recording: boolean; sent: number; points: LivePoint[] }>;
}

const Recorder = registerPlugin<RecorderPlugin>('Recorder');
const SHARE = 'ae3d-record-share';

export const canRecord = (): boolean => Capacitor.isNativePlatform();

/** La traccia come GPX, per importarla tra le attività. */
export function gpx(points: readonly LivePoint[], name: string): string {
  const trkpt = (t: number, lat: number, lon: number, alt: number | null): string => `<trkpt lat="${lat}" lon="${lon}">${alt === null ? '' : `<ele>${alt}</ele>`}<time>${new Date(t).toISOString()}</time></trkpt>`;
  const byTime = new Map(points.map((p) => [`${p[2]},${p[1]}`, p]));
  const body = segments(points)
    .map((s) => `<trkseg>${s.map((c) => byTime.get(`${c[0]},${c[1]}`)!).map((p) => trkpt(...p)).join('')}</trkseg>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Alpine Earth 3D" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name>${body}</trk></gpx>`;
}

const duration = (ms: number): string => `${Math.floor(ms / 3_600_000)}:${String(Math.floor(ms / 60_000) % 60).padStart(2, '0')}`;

export function recorderCard(map: maplibregl.Map, workerUrl: string | undefined, save: (file: File) => void): HTMLElement {
  const status = h('span', { class: 'snow-detail' });
  const button = h('button', { type: 'button', class: 'record-btn' }, ['● Registra']);
  const share = h('input', { type: 'checkbox', checked: localStorage.getItem(SHARE) === '1' });
  share.addEventListener('change', () => localStorage.setItem(SHARE, share.checked ? '1' : '0'));
  const card = h('section', { class: 'snow-legend record-card', 'aria-label': 'Registrazione' }, [button, h('label', { class: 'winter-toggle' }, [share, 'In diretta']), status]);
  let recording = false;
  let timer = 0;
  const refresh = async (): Promise<void> => {
    clearTimeout(timer);
    const s = await Recorder.status();
    recording = s.recording;
    button.textContent = recording ? '■ Ferma' : '● Registra';
    share.disabled = recording;
    if (!recording) return;
    const last = s.points.at(-1);
    const live = share.checked ? ` · inviati ${Math.min(s.sent, s.points.length)}/${s.points.length}` : '';
    status.textContent = last ? `${duration(last[0] - s.points[0][0])} · ${lengthKm(s.points).toFixed(1).replace('.', ',')} km${live}` : 'Aspetto il GPS…';
    if (last) drawTrack(map, 'record-track', s.points, '#d2186b');
    timer = window.setTimeout(() => void refresh(), 5000);
  };
  const toggle = async (): Promise<void> => {
    try {
      if (!recording) {
        const key = share.checked ? (localStorage.getItem(LIVE_KEY) ?? '') : '';
        if (share.checked && !key) return void (status.textContent = 'Per la diretta metti la chiave nel Menu.');
        await Recorder.start({ url: share.checked ? (workerUrl ?? '') : '', key });
      } else {
        await Recorder.stop();
        const { points } = await Recorder.status();
        const name = `Uscita del ${new Date().toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
        if (points.length > 1) save(new File([gpx(points, name)], `${name}.gpx`, { type: 'application/gpx+xml' }));
        status.textContent = points.length > 1 ? 'Salvata in «Le mie attività».' : 'Nessun punto registrato.';
      }
      // Il servizio parte o si ferma un attimo dopo.
      window.setTimeout(() => void refresh(), 800);
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
    }
  };
  button.addEventListener('click', () => void toggle());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  void refresh();
  return card;
}
