import * as maplibregl from 'maplibre-gl';
import { h } from '../ui/dom';
import { extractUrls, interpretShared, parseLocationUrl, placeQuery, sharedParams, withoutSharedParams, type SharedLocation, type SharedParams } from '../lib/sharedLocation';

/** Zoom di arrivo: quello del link, ma entro limiti utili in 3D (né il mondo intero né il singolo masso). */
export function arrivalZoom(z: number | undefined): number {
  return z === undefined ? 15 : Math.min(16, Math.max(12, z));
}

export function coordsText(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** Segnaposto di una posizione condivisa: punto sul terreno con nome e coordinate, rimovibile dal fumetto. */
export class SharedPin {
  private marker: maplibregl.Marker | null = null;

  constructor(private readonly map: maplibregl.Map) {}

  show(p: SharedLocation): void {
    this.remove();
    const name = p.label ?? 'Posizione condivisa';
    const el = h('div', { class: 'shared-pin', role: 'img', 'aria-label': name, title: name }, [h('span')]);
    const popup = new maplibregl.Popup({ offset: 22, closeButton: false, className: 'shared-pin-popup', maxWidth: '260px' }).setDOMContent(
      h('div', {}, [
        h('strong', {}, [name]),
        h('p', {}, [coordsText(p.lat, p.lng)]),
        h('button', { type: 'button', class: 'shared-pin-remove', onclick: () => this.remove() }, ['Togli il segnaposto']),
      ]),
    );
    this.marker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).setPopup(popup).addTo(this.map);
    this.marker.togglePopup();
  }

  remove(): void {
    this.marker?.remove();
    this.marker = null;
  }
}

export interface SharedOpenEnv {
  /** URL del Worker per risolvere i link brevi (`/link`), se configurato. */
  workerUrl?: string;
  /** Posizione pronta: volo e segnaposto. */
  onLocation(p: SharedLocation): void;
  /** Messaggio per l'utente (link non riconosciuto, link breve non risolto…). */
  notify(text: string): void;
  /** Ricerca per nome (Photon), per i link che portano a un indirizzo invece che a coordinate. */
  geocode?: (query: string) => Promise<SharedLocation | null>;
  fetchFn?: typeof fetch;
}

/** Risolve un link breve (maps.app.goo.gl…) nel link completo tramite il Worker. */
export async function resolveShortLink(url: string, workerUrl: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const res = await fetchFn(`${workerUrl}/link?u=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const body = (await res.json()) as { url?: unknown };
  return typeof body.url === 'string' ? body.url : null;
}

/**
 * All'avvio: se la pagina è stata aperta da una condivisione (Android, `share_target`) o da un link `geo:`
 * (`protocol_handlers`), toglie subito i parametri dall'indirizzo (un ricaricamento non la ripete) e
 * porta la mappa sul punto. Restituisce true se c'era una condivisione.
 */
export async function openSharedFromUrl(env: SharedOpenEnv): Promise<boolean> {
  const params = sharedParams(new URLSearchParams(location.search));
  if (!params) return false;
  history.replaceState(history.state, '', `${location.pathname}${withoutSharedParams(location.search)}${location.hash}`);
  await openShared(params, env);
  return true;
}

const offline = (): boolean => globalThis.navigator?.onLine === false;

const NOT_FOUND = 'Condivisione: nessuna posizione riconosciuta nel testo ricevuto. Prova a condividere il punto sulla mappa o le coordinate.';
const SHORT_FAIL = 'Condivisione: il link breve non contiene coordinate e non si è potuto leggere. Riprova con la rete attiva, oppure condividi le coordinate del punto.';

export async function openShared(params: SharedParams, env: SharedOpenEnv): Promise<void> {
  const r = interpretShared(params);
  if (r.kind === 'location') return env.onLocation(r.location);
  let full: string | null = null;
  let label: string | undefined;
  if (r.kind === 'short-link') {
    label = r.label;
    if (!env.workerUrl || offline()) return env.notify(SHORT_FAIL);
    full = await resolveShortLink(r.url, env.workerUrl, env.fetchFn).catch(() => null);
    if (!full) return env.notify(SHORT_FAIL);
    const p = parseLocationUrl(full);
    if (p) return env.onLocation(p.label || !label ? p : { ...p, label });
  }
  // Link a un indirizzo o a un nome (senza coordinate): ricerca per nome, con risultato da verificare.
  const urls = full ? [full] : extractUrls([params.url, params.text].filter(Boolean).join('\n'));
  const query = urls.map(placeQuery).find((q) => q !== null) ?? null;
  if (!query || !env.geocode || offline()) return env.notify(NOT_FOUND);
  const found = await env.geocode(query).catch(() => null);
  if (!found) return env.notify(`Condivisione: il link indica «${query}» senza coordinate e la ricerca per nome non ha trovato nulla.`);
  env.onLocation({ ...found, label: label ?? found.label ?? query });
  env.notify(`Condivisione: il link indica un indirizzo, non un punto. Posizione cercata per nome («${query}»): verificala sulla mappa.`);
}
