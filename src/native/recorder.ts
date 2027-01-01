/**
 * Registrazione nell'app Android (android/…/RecorderService.java): il tasto «Registra», la traccia sulla mappa mentre
 * cresce e, alla fine, il salvataggio in «Le mie attività». Nel browser non compare.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type * as maplibregl from 'maplibre-gl';
import { Share } from '@capacitor/share';
import { drawTrack } from '../live/draw';
import { lengthKm, segments, type LivePoint } from '../live/track';
import { h } from '../ui/dom';

interface RecorderPlugin {
  start(): Promise<void>;
  live(o: { url: string; key: string }): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<{ recording: boolean; sent: number; points: LivePoint[] }>;
}

const Recorder = registerPlugin<RecorderPlugin>('Recorder');
const SESSION = 'ae3d-live-session';

interface Session {
  id: string;
  token: string;
  until: number;
  /** Il link corto da mandare. */
  link?: string;
}

const session = (): Session | null => {
  const s = JSON.parse(localStorage.getItem(SESSION) ?? 'null') as Session | null;
  return s && s.until > Date.now() ? s : null;
};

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
  const share = h('button', { type: 'button', class: 'record-live' }, ['Condividi in diretta']);
  const stopLive = h('button', { type: 'button', class: 'record-live', hidden: true }, ['Interrompi diretta']);
  const card = h('section', { class: 'snow-legend record-card', 'aria-label': 'Registrazione' }, [button, share, stopLive, status]);
  let recording = false;
  let timer = 0;
  const refresh = async (): Promise<void> => {
    clearTimeout(timer);
    const s = await Recorder.status();
    recording = s.recording;
    button.textContent = recording ? '■ Ferma' : '● Registra';
    share.hidden = !recording;
    stopLive.hidden = !recording || !session();
    if (!recording) return;
    const last = s.points.at(-1);
    status.textContent = last ? `${duration(last[0] - s.points[0][0])} · ${lengthKm(s.points).toFixed(1).replace('.', ',')} km${session() ? ' · in diretta' : ''}` : 'Aspetto il GPS…';
    if (last) drawTrack(map, 'record-track', s.points, '#d2186b');
    timer = window.setTimeout(() => void refresh(), 5000);
  };
  const act = async (action: () => Promise<void>): Promise<void> => {
    try {
      await action();
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
    }
    // Il servizio parte o si ferma un attimo dopo.
    window.setTimeout(() => void refresh(), 800);
  };
  const toggle = async (): Promise<void> => {
    if (!recording) {
      // Ogni uscita ha la sua diretta, solo se la si chiede.
      localStorage.removeItem(SESSION);
      return Recorder.start();
    }
    await Recorder.stop();
    const { points } = await Recorder.status();
    const name = `Uscita del ${new Date().toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
    if (points.length > 1) save(new File([gpx(points, name)], `${name}.gpx`, { type: 'application/gpx+xml' }));
    status.textContent = points.length > 1 ? 'Salvata in «Le mie attività».' : 'Nessun punto registrato.';
  };
  const goLive = async (): Promise<void> => {
    if (!workerUrl) throw new Error('Diretta non disponibile.');
    let s = session();
    if (!s) {
      const res = await fetch(`${workerUrl}/live/session`, { method: 'POST', signal: AbortSignal.timeout(20_000) });
      if (res.status === 429) throw new Error('Troppe dirette in corso: riprova più tardi.');
      if (!res.ok) throw new Error('Serve la connessione per creare la diretta.');
      s = (await res.json()) as Session;
      localStorage.setItem(SESSION, JSON.stringify(s));
      await Recorder.live({ url: `${workerUrl}/live/session/${s.id}/points`, key: s.token });
    }
    // Chiudere il foglio di condivisione non è un errore.
    await Share.share({ title: 'Seguimi in diretta', url: s.link ?? `${workerUrl}/l/${s.id}` }).catch(() => undefined);
  };
  const end = async (): Promise<void> => {
    const s = session();
    if (!s) return;
    const res = await fetch(`${workerUrl}/live/session/${s.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok && res.status !== 404) throw new Error('Non riuscito: la diretta è ancora attiva.');
    await Recorder.live({ url: '', key: '' });
    localStorage.removeItem(SESSION);
  };
  button.addEventListener('click', () => void act(toggle));
  share.addEventListener('click', () => void act(goLive));
  stopLive.addEventListener('click', () => void act(end));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  void refresh();
  return card;
}
