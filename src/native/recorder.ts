/**
 * Registrazione della traccia nell'app Android (android/…/RecorderService.java): un tasto nella colonna dei comandi
 * apre il pannello, da cui si avvia; chiuso il pannello la registrazione continua e lo stesso tasto, ora un punto rosso
 * che lampeggia, lo riapre. Nel browser non compare (se non in sviluppo, con una registrazione finta).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Share } from '@capacitor/share';
import type * as maplibregl from 'maplibre-gl';
import { drawTrack } from '../live/draw';
import { ascentM, lengthKm, movingMs, segments, type LivePoint } from '../live/track';
import { confirmDialog } from '../ui/confirmDialog';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { exportFile } from './exportFile';
import { altitudeProfile, profileSvg } from './profile';
import { deleteRecording, fileName, listRecordings, saveRecording, type Recording } from './recordings';

export interface RecorderPlugin {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  /** Finestra di Android per non limitare l'app a schermo spento. */
  unrestrict?(): Promise<void>;
  live(o: { url: string; key: string }): Promise<void>;
  status(): Promise<{ recording: boolean; paused: boolean; sent: number; points: LivePoint[]; battery?: number; batteryStart?: number; restarts?: number; unrestricted?: boolean }>;
}

const native = registerPlugin<RecorderPlugin>('Recorder');
const SESSION = 'ae3d-live-session';
/** Quanto tenere premuto «Fine», per non fermare per sbaglio. */
const HOLD_MS = 900;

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
    .map((s) => `<trkseg>${s.map((c) => byTime.get(`${c[0]},${c[1]}`)!).map((p) => trkpt(p[0], p[1], p[2], p[3])).join('')}</trkseg>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Alpine Earth 3D" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name>${body}</trk></gpx>`;
}

export function clockTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

const decimal = (v: number, digits = 1): string => v.toFixed(digits).replace('.', ',');

/** Quanta batteria è andata dall'inizio dell'uscita; vuoto se non si sa. */
export function batteryText(start: number | undefined, now: number | undefined): string {
  if (start === undefined || now === undefined || start < 0 || now < 0) return '';
  if (now > start) return `batteria in carica (${now}%)`;
  return `batteria: ${start - now}% usata (da ${start} a ${now}%)`;
}

/** Il buco più lungo tra due punti dello stesso tratto (ms). */
export function longestGapMs(points: readonly LivePoint[]): number {
  let longest = 0;
  for (let i = 1; i < points.length; i++) if (points[i][4] !== 1) longest = Math.max(longest, points[i][0] - points[i - 1][0]);
  return longest;
}

/** Da quanto un buco si segnala (fermi, il GPS non dà punti: sotto non vuol dire niente). */
const GAP_NOTE_MS = 180_000;

export function trackHealth(points: readonly LivePoint[], restarts: number, now: number, recording: boolean): string {
  const last = points.at(-1);
  const parts = [
    recording && last ? `ultimo punto GPS ${Math.max(0, Math.round((now - last[0]) / 1000))} s fa` : '',
    longestGapMs(points) >= GAP_NOTE_MS ? `buco più lungo ${Math.round(longestGapMs(points) / 60_000)} min` : '',
    restarts > 0 ? `interrotta e ripresa dal telefono ${restarts} ${restarts === 1 ? 'volta' : 'volte'}` : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

export interface RecorderOptions {
  map: maplibregl.Map;
  workerUrl: string | undefined;
  /** Il tasto nella colonna; il clic è dato qui. */
  button: HTMLButtonElement;
  save(file: File): void;
  /** Il pannello si apre: gli altri pannelli si chiudono. */
  onOpen(): void;
  plugin?: RecorderPlugin;
  /** Carica una registrazione su un servizio collegato e dice com'è andata. */
  upload: { intervals(file: File, r: Recording): Promise<string>; strava(file: File, r: Recording): Promise<string> };
}

export class RecorderPanel {
  readonly root: HTMLElement;
  private readonly recorder: RecorderPlugin;
  private recording = false;
  private paused = false;
  private points: LivePoint[] = [];
  private readonly battery = h('div', { class: 'record-battery' });
  private readonly health = h('div', { class: 'record-battery' });
  private readonly warning = h('div', { class: 'record-warning', hidden: true }, [
    'Il telefono può fermare la registrazione a schermo spento.',
    h('button', { type: 'button', class: 'record-small', onclick: () => void this.recorder.unrestrict?.() }, ['Consenti in background']),
  ]);
  private timer = 0;
  private hold = 0;
  private busy = false;
  private readonly values: Record<'time' | 'km' | 'up' | 'alt' | 'speed', HTMLElement>;
  private readonly status = h('div', { class: 'meteo-status', role: 'status' });
  private readonly title = h('strong', { class: 'meteo-when' }, ['Registrazione']);
  private readonly pauseButton: HTMLButtonElement;
  private readonly shareButton: HTMLButtonElement;
  private readonly endButton: HTMLButtonElement;
  private readonly stopLive: HTMLButtonElement;
  private readonly startButton: HTMLButtonElement;
  private readonly actions: HTMLElement;
  private readonly list = h('div', { class: 'record-list' });
  private readonly chart = h('div', { class: 'record-chart', hidden: true });

  constructor(private readonly o: RecorderOptions) {
    this.recorder = o.plugin ?? native;
    const value = (): HTMLElement => h('b', {}, ['–']);
    this.values = { time: value(), km: value(), up: value(), alt: value(), speed: value() };
    const stat = (v: HTMLElement, label: string, wide = false): HTMLElement => h('div', { class: wide ? 'record-stat wide' : 'record-stat' }, [v, h('span', {}, [label])]);
    const action = (className: string, label: string, onclick?: () => void): HTMLButtonElement => h('button', { type: 'button', class: className, ...(onclick ? { onclick } : {}) }, [label]);
    this.pauseButton = action('record-action', 'Pausa', () => void this.act(() => (this.paused ? this.recorder.resume() : this.recorder.pause())));
    this.shareButton = action('record-action', 'Condividi', () => void this.act(() => this.goLive()));
    this.endButton = action('record-action record-end', 'Fine');
    this.stopLive = action('record-stop-live', 'Interrompi la diretta', () => void this.act(() => this.endLive()));
    this.holdToEnd();
    this.startButton = action('record-action record-start', 'Avvia', () => void this.act(() => this.begin()));
    this.actions = h('div', { class: 'record-actions' }, [this.pauseButton, this.shareButton, this.endButton]);
    this.root = h('section', { class: 'meteo-panel record-panel', 'aria-label': 'Registrazione', hidden: true }, [
      h('div', { class: 'meteo-head' }, [this.title, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi il pannello', onclick: () => this.setOpen(false) }, [svg(ICON.close)])]),
      h('div', { class: 'record-stats' }, [
        stat(this.values.time, 'tempo', true),
        stat(this.values.km, 'km'),
        stat(this.values.up, 'm di salita'),
        stat(this.values.alt, 'm di quota'),
        stat(this.values.speed, 'km/h media'),
      ]),
      this.chart,
      this.warning,
      this.health,
      this.battery,
      this.startButton,
      this.actions,
      this.status,
      this.stopLive,
      this.list,
    ]);
    o.button.addEventListener('click', () => this.setOpen(true));
    new ResizeObserver(() => {
      if (!this.root.hidden) document.body.style.setProperty('--meteo-h', `${this.root.offsetHeight}px`);
    }).observe(this.root);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.refresh();
    });
    o.map.on('style.load', () => this.draw());
    this.paintButton();
    void this.refresh();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  setOpen(open: boolean): void {
    if (open === this.isOpen) return;
    if (open) this.o.onOpen();
    this.root.hidden = !open;
    document.body.classList.toggle('record-mode', open);
    if (open) {
      void this.refresh();
      void this.paintList();
    }
  }

  /** Le registrazioni fatte: si esportano o si caricano più tardi. Non durante una registrazione. */
  private async paintList(): Promise<void> {
    const all = this.recording ? [] : await listRecordings().catch(() => []);
    const row = (r: Recording): HTMLElement => {
      const file = (): File => new File([r.gpx], fileName(r.name), { type: 'application/gpx+xml' });
      const small = (label: string, onclick: () => void): HTMLElement => h('button', { type: 'button', class: 'record-small', onclick }, [label]);
      const remove = async (): Promise<void> => {
        const ok = await confirmDialog({ title: 'Eliminare la registrazione?', body: [`«${r.name}» non si potrà più esportare né caricare. La traccia in «Le mie attività» resta.`], confirm: 'Elimina' });
        if (!ok) return;
        await deleteRecording(r.id);
        await this.paintList();
      };
      return h('div', { class: 'record-item' }, [
        h('strong', {}, [`${r.name} · ${decimal(r.km)} km`]),
        h('div', {}, [
          small('Esporta GPX', () => void this.act(() => exportFile(file().name, r.gpx, 'application/gpx+xml'))),
          small('Intervals.icu', () => void this.act(async () => void (this.status.textContent = await this.o.upload.intervals(file(), r)))),
          small('Strava', () => void this.act(async () => void (this.status.textContent = await this.o.upload.strava(file(), r)))),
          small('Elimina', () => void remove()),
        ]),
      ]);
    };
    this.list.replaceChildren(...(all.length ? [h('h3', {}, ['Le tue registrazioni']), ...all.map(row)] : []));
  }

  /** La diretta da «Condividi»: se non si sta registrando, comincia. */
  shareLive(): void {
    this.setOpen(true);
    void this.act(async () => {
      if (!this.recording) await this.begin();
      await this.goLive();
    });
  }

  private async begin(): Promise<void> {
    // Ogni uscita ha la sua diretta, solo se la si chiede.
    localStorage.removeItem(SESSION);
    this.points = [];
    this.status.textContent = '';
    this.battery.textContent = '';
    this.list.replaceChildren();
    await this.recorder.start();
  }

  private async finish(): Promise<void> {
    await this.recorder.stop();
    const { points } = await this.recorder.status();
    const name = `Uscita del ${new Date().toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
    if (points.length <= 1) {
      this.status.textContent = 'Nessun punto registrato.';
      return;
    }
    const text = gpx(points, name);
    // Prima la copia completa: le domande dell'importazione (caricare su Intervals.icu?) vengono dopo.
    await saveRecording({ id: points[0][0], name, km: lengthKm(points), gpx: text }).catch((e: unknown) => console.warn('[registrazioni]', e));
    this.o.save(new File([text], fileName(name), { type: 'application/gpx+xml' }));
    this.status.textContent = 'Salvata in «Le mie attività».';
    this.recording = false;
    await this.paintList();
  }

  /** «Fine» va tenuto premuto; da tastiera basta il tasto. */
  private holdToEnd(): void {
    const cancel = (hint: boolean): void => {
      if (!this.hold) return;
      clearTimeout(this.hold);
      this.hold = 0;
      this.endButton.classList.remove('holding');
      if (hint) this.status.textContent = 'Tieni premuto «Fine» per terminare.';
    };
    this.endButton.addEventListener('pointerdown', () => {
      this.endButton.classList.add('holding');
      this.hold = window.setTimeout(() => {
        cancel(false);
        void this.act(() => this.finish());
      }, HOLD_MS);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) this.endButton.addEventListener(type, () => cancel(type === 'pointerup'));
    this.endButton.addEventListener('contextmenu', (e) => e.preventDefault());
    this.endButton.addEventListener('click', (e) => {
      if (e.detail === 0) void this.act(() => this.finish());
    });
  }

  private async act(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await action();
    } catch (e) {
      this.status.textContent = e instanceof Error ? e.message : String(e);
    }
    this.busy = false;
    await this.refresh();
    // Il servizio parte o si ferma un attimo dopo.
    window.setTimeout(() => void this.refresh(), 800);
  }

  private async refresh(): Promise<void> {
    clearTimeout(this.timer);
    const s = await this.recorder.status();
    this.recording = s.recording;
    this.paused = s.paused;
    this.points = s.points;
    // Finita l'uscita resta l'ultimo valore letto mentre registrava.
    if (this.recording) this.battery.textContent = batteryText(s.batteryStart, s.battery);
    this.warning.hidden = s.unrestricted !== false;
    this.health.textContent = trackHealth(s.points, s.restarts ?? 0, Date.now(), s.recording);
    this.describe();
    this.paintButton();
    if (!this.recording) return;
    this.draw();
    this.timer = window.setTimeout(() => void this.refresh(), this.isOpen ? 1000 : 5000);
  }

  private describe(): void {
    const points = this.points;
    const last = points.at(-1);
    const moving = movingMs(points);
    // Tra un punto e l'altro il tempo scorre lo stesso.
    const since = this.recording && !this.paused && last ? Math.min(60_000, Math.max(0, Date.now() - last[0])) : 0;
    const km = lengthKm(points);
    this.values.time.textContent = clockTime(moving + since);
    this.values.km.textContent = decimal(km, 2);
    this.values.up.textContent = String(Math.round(ascentM(points)));
    this.values.alt.textContent = last && last[3] !== null ? last[3].toLocaleString('it-IT') : '–';
    this.values.speed.textContent = moving > 30_000 ? decimal(km / (moving / 3_600_000)) : '–';
    const profile = altitudeProfile(points);
    this.chart.hidden = !profile;
    if (profile) this.chart.replaceChildren(svg(profileSvg(profile)), h('span', { class: 'record-max' }, [`${profile.max.toLocaleString('it-IT')} m`]), h('span', { class: 'record-min' }, [`${profile.min.toLocaleString('it-IT')} m`]));
    const live = this.recording && session() !== null;
    this.title.textContent = !this.recording ? (points.length ? 'Ultima registrazione' : 'Registrazione') : this.paused ? 'In pausa' : live ? 'Registro · in diretta' : 'Registro';
    this.startButton.hidden = this.recording;
    this.actions.hidden = !this.recording;
    this.pauseButton.textContent = this.paused ? 'Riprendi' : 'Pausa';
    this.stopLive.hidden = !live;
    if (this.recording && !last && !this.status.textContent) this.status.textContent = 'Aspetto il GPS…';
    else if (last && this.status.textContent === 'Aspetto il GPS…') this.status.textContent = '';
  }

  private paintButton(): void {
    const state = !this.recording ? 'idle' : this.paused ? 'paused' : 'recording';
    const label = state === 'idle' ? 'Registra la traccia' : state === 'paused' ? 'Registrazione in pausa: apri' : 'Registrazione in corso: apri';
    const b = this.o.button;
    if (b.dataset.state === state) return;
    b.dataset.state = state;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.replaceChildren(svg(state === 'idle' ? ICON.record : state === 'paused' ? ICON.pause : ICON.recording));
  }

  private draw(): void {
    drawTrack(this.o.map, 'record-track', this.points, '#d2186b');
  }

  private async goLive(): Promise<void> {
    const url = this.o.workerUrl;
    if (!url) throw new Error('Diretta non disponibile.');
    let s = session();
    if (!s) {
      const res = await fetch(`${url}/live/session`, { method: 'POST', signal: AbortSignal.timeout(20_000) });
      if (res.status === 429) throw new Error('Troppe dirette in corso: riprova più tardi.');
      if (!res.ok) throw new Error('Serve la connessione per creare la diretta.');
      s = (await res.json()) as Session;
      localStorage.setItem(SESSION, JSON.stringify(s));
      await this.recorder.live({ url: `${url}/live/session/${s.id}/points`, key: s.token });
    }
    // Chiudere il foglio di condivisione non è un errore.
    await Share.share({ title: 'Seguimi in diretta', url: s.link ?? `${url}/l/${s.id}` }).catch(() => undefined);
  }

  private async endLive(): Promise<void> {
    const s = session();
    if (!s) return;
    const res = await fetch(`${this.o.workerUrl}/live/session/${s.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok && res.status !== 404) throw new Error('Non riuscito: la diretta è ancora attiva.');
    await this.recorder.live({ url: '', key: '' });
    localStorage.removeItem(SESSION);
    this.status.textContent = 'Diretta interrotta.';
  }
}
