/**
 * «Salva la mappa per l'uso offline» nella scheda di un itinerario: scarica le tessere delle fonti visibili (foto o
 * cartina, terreno, nomi) nel riquadro del percorso, più quelle degli archivi di sentieri e itinerari, e le registra
 * fra le aree salvate (Menu, «Uso offline»).
 */
import type * as maplibregl from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import type { Line } from '../profile/geometry';
import { h } from '../ui/dom';
import { planDownload, runDownload, type DownloadEnv, type DownloadPlan } from './download';
import { fmtBytes, offlineSupport, requestPersist } from './offline';
import { lngLatToTile, MAX_DOWNLOAD_TILES, type LngLatBox } from './tiles';
import { recordCacheKeys, saveZone } from './zones';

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
}

export function routeOfflineBlock(o: RouteOfflineOptions): (lines: Line[]) => HTMLElement {
  let busy = false;
  return (lines) => {
    const text = h('div', { class: 'route-profile-note' }, ['Per averla senza rete: foto o cartina come le vedi ora, terreno e nomi attorno al percorso.']);
    const button = h('button', { type: 'button', class: 'route-offline-btn' }, ['Salva la mappa per l’uso offline']);
    const box = h('div', { class: 'route-offline' }, [button, text]);
    if (offlineSupport() !== 'attivo') {
      button.disabled = true;
      text.textContent = offlineSupport() === 'sviluppo' ? 'L’uso offline funziona nel sito pubblicato, non in questa versione di prova.' : 'Questo browser non permette l’uso offline.';
      return box;
    }
    let plan: DownloadPlan | undefined;
    let abort: AbortController | undefined;
    const name = o.name();
    const run = async (p: DownloadPlan): Promise<void> => {
      busy = true;
      abort = new AbortController();
      button.textContent = 'Annulla';
      void requestPersist();
      const recorder = recordCacheKeys();
      try {
        const res = await runDownload(p, o.env, abort.signal, (s) => (text.textContent = `${num(s.done)} di ${num(s.total)} tessere, ${fmtBytes(s.bytes)}…`));
        await fetchArchives(o.map, p.box, abort.signal).catch(() => undefined);
        const saved = res.done - res.failed;
        if (saved > 0) {
          await saveZone({ id: `z${Date.now()}`, name, savedAt: Date.now(), box: p.box, detail: `Itinerario, fino a zoom ${ROUTE_ZOOM}`, tiles: saved, bytes: res.bytes, thumb: null, partial: abort.signal.aborted }, recorder.stop());
          o.onSaved();
        }
        text.textContent = `${abort.signal.aborted ? 'Interrotto' : 'Salvata'}: ${fmtBytes(res.bytes)}. La trovi in Menu, «Uso offline», dove puoi anche eliminarla. Meteo e bollettino richiedono la rete.`;
        button.hidden = true;
      } catch {
        text.textContent = 'Download non riuscito.';
        button.textContent = 'Salva la mappa per l’uso offline';
      } finally {
        recorder.stop();
        abort = undefined;
        plan = undefined;
        busy = false;
      }
    };
    button.addEventListener('click', () => {
      if (abort) return abort.abort();
      if (plan) return void run(plan);
      if (busy) return void (text.textContent = 'C’è già un altro download in corso.');
      text.textContent = 'Calcolo quanto serve…';
      void planDownload(o.map, routeBox(lines), ROUTE_ZOOM, o.env).then(
        (p) => {
          if (p.total > MAX_DOWNLOAD_TILES) return void (text.textContent = 'Percorso troppo grande per un solo download: usa «Uso offline» nel menu.');
          plan = p;
          text.textContent = `Circa ${fmtBytes(p.estimatedBytes)} (${num(p.total)} tessere), stima.`;
          button.textContent = 'Scarica';
        },
        () => (text.textContent = 'Stima non riuscita.'),
      );
    });
    return box;
  };
}
