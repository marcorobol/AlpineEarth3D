/**
 * Traccia in diretta nell'app. Chi guarda apre `?live=<id>`: la traccia si disegna e si aggiorna da sola. Il titolare,
 * dal Menu, mette la sua chiave una volta e crea o interrompe il link (worker/live.ts). Non è un dispositivo di sicurezza.
 */
import type * as maplibregl from 'maplibre-gl';
import { h } from '../ui/dom';
import { ago, lengthKm, segments, type LivePoint } from './track';

const SOURCE = 'live-track';
const LAYERS = ['live-casing', 'live-line', 'live-head'];
const KEY = 'ae3d-live-key';
const LINK = 'ae3d-live-link';
/** Ogni quanto si chiedono i punti nuovi. */
const POLL_MS = 20_000;

interface Link {
  id: string;
  until: number;
}

const clock = (t: number): string => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const viewUrl = (id: string): string => `${location.origin}${location.pathname}?live=${id}`;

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
    this.card.hidden = false;
    void this.poll();
  }

  close(): void {
    this.id = null;
    clearTimeout(this.timer);
    this.card.hidden = true;
    for (const layer of LAYERS) if (this.map.getLayer(layer)) this.map.removeLayer(layer);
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
      if (res.status === 404) return void (this.status.textContent = 'Link scaduto o interrotto.');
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
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        ...segments(this.points)
          .filter((s) => s.length > 1)
          .map((coordinates): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
        { type: 'Feature', properties: { head: true }, geometry: { type: 'Point', coordinates: [last[2], last[1]] } },
      ],
    };
    try {
      const source = this.map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (source) source.setData(data);
      else this.map.addSource(SOURCE, { type: 'geojson', data });
      const line = (id: string, color: string, width: number): void => {
        if (!this.map.getLayer(id)) this.map.addLayer({ id, type: 'line', source: SOURCE, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width } });
      };
      line(LAYERS[0], '#ffffff', 7);
      line(LAYERS[1], '#d2186b', 4);
      if (!this.map.getLayer(LAYERS[2])) this.map.addLayer({ id: LAYERS[2], type: 'circle', source: SOURCE, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': '#d2186b', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
      if (!this.fitted) {
        this.fitted = true;
        const lngs = this.points.map((p) => p[2]);
        const lats = this.points.map((p) => p[1]);
        this.map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 80, maxZoom: 14, duration: 1200 });
      }
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }
}

/** La sezione del Menu per chi trasmette. */
export function liveSection(workerUrl: string | undefined): HTMLElement {
  const root = h('div', { class: 'live-section' });
  const message = h('p', { class: 'snow-detail' });
  const call = async (path: string, method: string): Promise<Response> => fetch(`${workerUrl}${path}`, { method, headers: { Authorization: `Bearer ${localStorage.getItem(KEY) ?? ''}` }, signal: AbortSignal.timeout(20_000) });
  const button = (label: string, onclick: () => void): HTMLElement => h('button', { type: 'button', class: 'sheet-link sheet-link-btn', onclick }, [label]);
  const render = (): void => {
    const link = JSON.parse(localStorage.getItem(LINK) ?? 'null') as Link | null;
    const title = h('h2', {}, ['Traccia in diretta']);
    if (!localStorage.getItem(KEY)) {
      const input = h('input', { type: 'password', class: 'live-key', placeholder: 'Chiave di trasmissione', 'aria-label': 'Chiave di trasmissione', autocomplete: 'off' });
      return void root.replaceChildren(
        title,
        input,
        button('Salva la chiave', () => {
          if (input.value.trim()) localStorage.setItem(KEY, input.value.trim());
          message.textContent = '';
          render();
        }),
      );
    }
    const active = link && link.until > Date.now() ? link : null;
    const share = async (): Promise<void> => {
      const url = viewUrl(active!.id);
      try {
        if (navigator.share) await navigator.share({ title: 'La mia traccia in diretta', url });
        else {
          await navigator.clipboard.writeText(url);
          message.textContent = 'Link copiato.';
        }
      } catch {
        message.textContent = url;
      }
    };
    const create = async (): Promise<void> => {
      try {
        const res = await call('/live/share?ore=24', 'POST');
        if (res.status === 401) {
          localStorage.removeItem(KEY);
          message.textContent = 'Chiave non valida.';
          return render();
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        localStorage.setItem(LINK, JSON.stringify(await res.json()));
        message.textContent = '';
        render();
      } catch {
        message.textContent = 'Non riuscito: controlla la connessione.';
      }
    };
    const stop = async (): Promise<void> => {
      const res = await call(`/live/share/${active!.id}`, 'DELETE').catch(() => null);
      if (!res?.ok) return void (message.textContent = 'Non riuscito: il link è ancora attivo.');
      localStorage.removeItem(LINK);
      message.textContent = 'Link interrotto.';
      render();
    };
    root.replaceChildren(
      title,
      h('p', { class: 'snow-detail' }, [active ? `Link attivo fino a ${new Date(active.until).toLocaleString('it-IT', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.` : 'Crea un link: chi lo apre vede i tuoi punti per 24 ore.']),
      ...(active ? [button('Condividi il link', () => void share()), button('Interrompi il link', () => void stop())] : [button('Crea il link', () => void create())]),
      button('Dimentica la chiave', () => {
        localStorage.removeItem(KEY);
        render();
      }),
      message,
    );
  };
  render();
  return root;
}
