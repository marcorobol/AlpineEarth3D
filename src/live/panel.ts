/**
 * Traccia in diretta per chi guarda: aperto un link (`?live=<id>` o, nell'app Android, quello condiviso), la traccia si
 * disegna e si aggiorna da sola (worker/live.ts). Non è un dispositivo di sicurezza.
 */
import type * as maplibregl from 'maplibre-gl';
import { h } from '../ui/dom';
import { drawTrack, trackLayers } from './draw';
import { ago, lengthKm, type LivePoint } from './track';

const SOURCE = 'live-track';
/** Ogni quanto si chiedono i punti nuovi. */
const POLL_MS = 20_000;

const clock = (t: number): string => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

export class LiveView {
  /** La scheda di chi guarda, in basso. */
  readonly card: HTMLElement;
  private readonly status = h('span', { class: 'snow-detail' }, ['Carico…']);
  private points: LivePoint[] = [];
  private timer = 0;
  private id: string | null = null;
  private fitted = false;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly workerUrl: string | undefined,
  ) {
    this.card = h('section', { class: 'snow-legend live-card', 'aria-label': 'Traccia in diretta', hidden: true }, [
      h('button', { type: 'button', class: 'legend-close', 'aria-label': 'Chiudi la diretta', onclick: () => this.close() }, ['×']),
      h('strong', {}, ['Traccia in diretta']),
      this.status,
    ]);
    map.on('style.load', () => this.draw());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.id) void this.poll();
    });
  }

  open(id: string): void {
    this.id = id;
    this.fitted = false;
    this.points = [];
    this.card.hidden = false;
    void this.poll();
  }

  close(): void {
    this.id = null;
    clearTimeout(this.timer);
    this.card.hidden = true;
    for (const layer of trackLayers(SOURCE)) if (this.map.getLayer(layer)) this.map.removeLayer(layer);
    if (this.map.getSource(SOURCE)) this.map.removeSource(SOURCE);
    history.replaceState(history.state, '', `${location.pathname}${location.hash}`);
  }

  private async poll(): Promise<void> {
    const id = this.id;
    if (!id) return;
    clearTimeout(this.timer);
    if (!this.workerUrl) return void (this.status.textContent = 'Non disponibile in questa installazione.');
    try {
      // Si richiede tutto: i punti rimasti senza segnale arrivano in ritardo, con la loro ora.
      const res = await fetch(`${this.workerUrl}/live/view/${id}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return void (this.status.textContent = 'Diretta scaduta o interrotta.');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { points } = (await res.json()) as { points: LivePoint[] };
      if (id !== this.id) return;
      this.points = points;
      this.describe();
      this.draw();
    } catch {
      this.status.textContent = 'Senza collegamento: riprovo.';
    }
    if (id === this.id && !document.hidden) this.timer = window.setTimeout(() => void this.poll(), POLL_MS);
  }

  private describe(): void {
    const last = this.points.at(-1);
    if (!last) return void (this.status.textContent = 'Ancora nessun punto.');
    const alt = last[3] === null ? '' : ` · ${last[3].toLocaleString('it-IT')} m`;
    this.status.textContent = `Ultimo punto ${ago(Date.now() - last[0])} (${clock(last[0])})${alt} · ${lengthKm(this.points).toFixed(1).replace('.', ',')} km`;
  }

  private draw(): void {
    const last = this.points.at(-1);
    if (!this.id || !last) return;
    drawTrack(this.map, SOURCE, this.points, '#d2186b');
    if (!this.fitted) {
      this.fitted = true;
      const lngs = this.points.map((p) => p[2]);
      const lats = this.points.map((p) => p[1]);
      this.map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 80, maxZoom: 14, duration: 1200 });
    }
  }
}
