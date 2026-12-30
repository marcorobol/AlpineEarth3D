/**
 * «Salva la mappa per l'uso offline» nella scheda di un itinerario: scarica le tessere delle fonti visibili (foto o
 * cartina, terreno, nomi) nel riquadro del percorso, più quelle degli archivi di sentieri e itinerari, e le registra
 * fra le aree salvate (Menu, «Uso offline»).
 */
import type * as maplibregl from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import type { Line } from '../profile/geometry';
import { h } from '../ui/dom';
import { planDownload, runDownload, type DownloadEnv } from './download';
import { fmtBytes, offlineSupport, requestPersist } from './offline';
import { routeSnapshot } from './thumb';
import { lngLatToTile, MAX_DOWNLOAD_TILES, type LngLatBox } from './tiles';
import { recordCacheKeys, saveZone, type SavedTrack } from './zones';

/** Dettaglio proposto: circa 3 m per pixel a 46°. */
const ROUTE_ZOOM = 15;
const MARGIN_M = 700;
const num = (n: number): string => n.toLocaleString('it-IT');

/** Riquadro [O, S, E, N] del percorso con un margine attorno. */
export function routeBox(lines: Line[], margin = MARGIN_M): LngLatBox {
  const all = lines.flat();
  const lngs = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const dLat = margin / 111_320;
  const dLng = margin / (111_320 * Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180));
  return [Math.min(...lngs) - dLng, Math.min(...lats) - dLat, Math.max(...lngs) + dLng, Math.max(...lats) + dLat];
}

/** Anteprima di un'area salvata da un percorso: il suo disegno (SVG in data URL), nord in alto. */
export function trackThumb(coords: [number, number][]): string {
  const k = Math.cos((coords[0][1] * Math.PI) / 180);
  const pts = coords.map(([lng, lat]) => [lng * k, -lat]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const side = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const d = pts.map(([x, y]) => `${(50 + ((x - cx) / side) * 84).toFixed(1)},${(50 + ((y - cy) / side) * 84).toFixed(1)}`).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e9e4d8"/><polyline points="${d}" fill="none" stroke="#1b1b1b" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${d}" fill="none" stroke="#ffd23f" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Il percorso da salvare con l'area: il primo (il più lungo), con coordinate a circa 1 m. */
export function savedTrack(lines: Line[], name: string, source?: string): SavedTrack | undefined {
  const coords = lines[0]?.map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] as [number, number]);
  return coords && coords.length > 1 ? { name, coords, ...(source ? { source } : {}) } : undefined;
}

/** Chiede le tessere vettoriali degli archivi PMTiles visibili: il service worker le salva come le altre. */
async function fetchArchives(map: maplibregl.Map, box: LngLatBox, signal: AbortSignal): Promise<void> {
  const style = map.getStyle();
  const used = new Set(style.layers.flatMap((l) => ('source' in l && l.layout?.visibility !== 'none' ? [l.source as string] : [])));
  for (const id of used) {
    const url = (style.sources[id] as { url?: string } | undefined)?.url;
    if (!url?.startsWith('pmtiles://')) continue;
    const archive = new PMTiles(url.slice('pmtiles://'.length));
    const header = await archive.getHeader();
    for (let z = Math.max(9, header.minZoom); z <= header.maxZoom; z++) {
      const [x0, y0] = lngLatToTile(box[0], box[3], z);
      const [x1, y1] = lngLatToTile(box[2], box[1], z);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          signal.throwIfAborted();
          await archive.getZxy(z, x, y, signal).catch(() => undefined);
        }
    }
  }
}

export interface RouteOfflineOptions {
  map: maplibregl.Map;
  env: DownloadEnv;
  /** Nome dell'area salvata (titolo della scheda aperta). */
  name(): string;
  /** Un'area è stata aggiunta: l'elenco nel menu si aggiorna. */
  onSaved(): void;
  /** Esito di un download la cui scheda nel frattempo è stata chiusa. */
  notify(text: string): void;
}

/** Il download in corso: uno alla volta, e continua anche se la scheda si chiude. */
interface Job {
  name: string;
  abort: AbortController;
  done: number;
  total: number;
  bytes: number;
  estimate: string;
  /** Blocchi a schermo da aggiornare. */
  views: Set<View>;
}

interface View {
  el: HTMLElement;
  paint(): void;
  end(text: string, saved: boolean): void;
}

const START = 'Salva la mappa per l’uso offline';

export function routeOfflineBlock(o: RouteOfflineOptions): (lines: Line[]) => HTMLElement {
  let job: Job | undefined;
  const paint = (): void => job?.views.forEach((v) => v.paint());

  /** Calcola quanto serve e scarica subito, senza chiedere conferma: si ferma con «Annulla». */
  async function run(j: Job, lines: Line[], track: SavedTrack | undefined): Promise<void> {
    const recorder = recordCacheKeys();
    let text = 'Download non riuscito.';
    let ok = false;
    try {
      // Subito, finché la mappa è com'è quando hai toccato il pulsante; senza immagine resta il disegno della traccia.
      const thumb = track ? ((await routeSnapshot(o.map, track.coords).catch(() => null)) ?? trackThumb(track.coords)) : null;
      const p = await planDownload(o.map, routeBox(lines), ROUTE_ZOOM, o.env);
      j.abort.signal.throwIfAborted();
      if (p.total > MAX_DOWNLOAD_TILES) {
        text = 'Percorso troppo grande per un solo download: usa «Uso offline» nel menu.';
        return;
      }
      j.total = p.total;
      j.estimate = `Stima: circa ${fmtBytes(p.estimatedBytes)} (${num(p.total)} tessere).`;
      paint();
      void requestPersist();
      const res = await runDownload(p, o.env, j.abort.signal, (s) => {
        [j.done, j.total, j.bytes] = [s.done, s.total, s.bytes];
        paint();
      });
      await fetchArchives(o.map, p.box, j.abort.signal).catch(() => undefined);
      const saved = res.done - res.failed;
      const partial = j.abort.signal.aborted;
      if (saved > 0) {
        await saveZone({ id: `z${Date.now()}`, name: j.name, savedAt: Date.now(), box: p.box, detail: `Itinerario, fino a zoom ${ROUTE_ZOOM}`, tiles: saved, bytes: res.bytes, thumb, partial, ...(track ? { track } : {}) }, recorder.stop());
        o.onSaved();
        ok = true;
        text = `${partial ? 'Interrotto, salvata in parte' : 'Salvata'}: ${fmtBytes(res.bytes)}. La trovi in Menu, «Uso offline», dove puoi anche eliminarla. Meteo e bollettino richiedono la rete.`;
      } else if (partial) text = 'Interrotto: niente di salvato.';
    } catch {
      if (j.abort.signal.aborted) text = 'Interrotto: niente di salvato.';
    } finally {
      recorder.stop();
      job = undefined;
      const open = [...j.views].filter((v) => v.el.isConnected);
      open.forEach((v) => v.end(text, ok));
      if (!open.length) o.notify(`«${j.name}»: ${text}`);
    }
  }

  return (lines) => {
    const button = h('button', { type: 'button', class: 'route-offline-btn' }, [START]);
    const bar = h('progress', { class: 'offline-progress', max: 1, value: 0, hidden: true });
    const text = h('div', { class: 'route-profile-note' }, ['Per averla senza rete: foto o cartina come le vedi ora, terreno e nomi attorno al percorso.']);
    const box = h('div', { class: 'route-offline' }, [button, bar, text]);
    if (offlineSupport() !== 'attivo') {
      button.disabled = true;
      text.textContent = offlineSupport() === 'sviluppo' ? 'L’uso offline funziona nel sito pubblicato, non in questa versione di prova.' : 'Questo browser non permette l’uso offline.';
      return box;
    }
    const name = o.name();
    // Si legge ora: durante il download la scheda può essere chiusa o cambiata.
    const source = document.querySelector<HTMLAnchorElement>('.route-card a.route-card-title')?.href;
    // Attività dall'API Strava: l'area si salva senza la traccia (cache al più 7 giorni).
    const temporary = document.querySelector('.route-card [data-temporary]') !== null;
    const track = temporary ? undefined : savedTrack(lines, name, source);
    const view: View = {
      el: box,
      paint: () => {
        if (!job) return;
        button.textContent = 'Annulla';
        bar.hidden = false;
        bar.max = job.total || 1;
        bar.value = job.done;
        text.textContent = job.estimate ? `${num(job.done)} di ${num(job.total)} tessere, ${fmtBytes(job.bytes)}. ${job.estimate}` : 'Calcolo quanto serve…';
      },
      end: (result, saved) => {
        bar.hidden = true;
        text.textContent = result;
        button.textContent = START;
        button.hidden = saved;
      },
    };
    // Riaperta la scheda del percorso che si sta salvando: si ritrovano avanzamento e «Annulla».
    if (job?.name === name) {
      job.views.add(view);
      view.paint();
    }
    button.addEventListener('click', () => {
      if (job) {
        if (job.views.has(view)) return job.abort.abort();
        return void (text.textContent = `C’è già un altro download in corso: «${job.name}».`);
      }
      job = { name, abort: new AbortController(), done: 0, total: 0, bytes: 0, estimate: '', views: new Set([view]) };
      view.paint();
      void run(job, lines, track);
    });
    return box;
  };
}
