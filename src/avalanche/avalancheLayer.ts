import type * as maplibregl from 'maplibre-gl';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import { BULLETIN_SITE, BULLETIN_URL, expired, LEVELS, parseBulletin, REGIONS_FILE, warningService, type RegionReport } from './bulletin';

const SOURCE = 'avalanche';
const FILL = 'avalanche-fill';
const LINE = 'avalanche-line';
/** Il bollettino può essere aggiornato in qualsiasi momento: si ricontrolla (indicazione di avalanche.report). */
const REFRESH_MS = 30 * 60_000;

const fmt = (iso: string): string => new Date(iso).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const link = (href: string, text: string): HTMLElement => h('a', { href, target: '_blank', rel: 'noopener' }, [text]);

/** Zone del bollettino colorate sul terreno col grado massimo; toccandone una, la scheda con il testo ufficiale. */
export class AvalancheLayer {
  readonly legend: HTMLElement;
  private readonly status: HTMLElement;
  private reports: Map<string, RegionReport> | null = null;
  private regions: GeoJSON.FeatureCollection | null = null;
  private card: OpenCard | null = null;
  private on = false;
  private fetched = 0;
  private request = 0;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly beforeLayer: () => string | undefined,
    /** Nel punto c'è un itinerario o una traccia: il tocco è loro. */
    private readonly taken: (point: maplibregl.Point) => boolean,
  ) {
    this.status = h('strong', {}, []);
    this.legend = h('section', { class: 'snow-legend avalanche-legend', 'aria-label': 'Bollettino valanghe', hidden: true }, [
      this.status,
      h('span', { class: 'snow-detail' }, ['Grado massimo della zona: tocca per il bollettino']),
      ...LEVELS.slice(1).map((l, i) => h('span', { class: 'snow-key' }, [h('i', { style: `background:${l.color}` }), `${i + 1}`, h('span', { class: 'avalanche-word' }, [` ${l.label}`])])),
      h('span', { class: 'snow-detail' }, [link(BULLETIN_SITE, 'valanghe.report'), ' · CC BY 4.0']),
    ]);
    map.on('click', (e) => this.open(e));
    map.on('style.load', () => this.draw());
    closeOnOtherCard(this, () => this.card?.close());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.card?.close();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.refresh();
    });
    window.setInterval(() => void this.refresh(), 5 * 60_000);
  }

  setOn(on: boolean): void {
    this.on = on;
    this.legend.hidden = !on;
    if (on) {
      this.status.textContent = 'Valanghe: carico il bollettino…';
      this.fetched = 0;
      return void this.refresh();
    }
    this.request++;
    this.card?.close();
    this.remove();
  }

  private async refresh(): Promise<void> {
    if (!this.on) return;
    // Anche senza riscaricare si controlla la scadenza.
    if (Date.now() - this.fetched < REFRESH_MS) return this.draw();
    const req = ++this.request;
    try {
      this.regions ??= (await (await fetch(`${import.meta.env.BASE_URL}${REGIONS_FILE}`)).json()) as GeoJSON.FeatureCollection;
      const res = await fetch(BULLETIN_URL, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reports = parseBulletin(await res.json());
      if (req !== this.request) return;
      this.reports = reports;
      this.fetched = Date.now();
      this.draw();
    } catch {
      if (req !== this.request) return;
      this.status.textContent = this.reports ? 'Valanghe: aggiornamento non riuscito' : 'Valanghe: bollettino non disponibile ora';
      this.draw();
    }
  }

  /** Solo i rapporti ancora validi. */
  private current(): RegionReport[] {
    return [...(this.reports?.values() ?? [])].filter((r) => !expired(r, Date.now()));
  }

  private draw(): void {
    if (!this.on || !this.regions || !this.reports) return;
    const valid = this.current();
    if (!valid.length) {
      this.status.textContent = 'Valanghe: nessun bollettino in corso di validità';
      this.card?.close();
      return this.remove();
    }
    this.status.textContent = `Valanghe: valido fino a ${fmt(valid[0].validTo)}`;
    const level = new Map(valid.map((r) => [r.id, r.level]));
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: this.regions.features.flatMap((f) => {
        const id = String(f.properties?.id);
        return level.has(id) ? [{ ...f, properties: { id, level: level.get(id) } }] : [];
      }),
    };
    try {
      const src = this.map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else this.map.addSource(SOURCE, { type: 'geojson', data, attribution: '<a href="https://valanghe.report/" target="_blank" rel="noopener">Bollettino valanghe Euregio</a> (CC BY 4.0)' });
      const color: maplibregl.ExpressionSpecification = ['match', ['get', 'level'], 1, LEVELS[1].color, 2, LEVELS[2].color, 3, LEVELS[3].color, 4, LEVELS[4].color, 5, LEVELS[5].color, LEVELS[0].color];
      if (!this.map.getLayer(FILL)) this.map.addLayer({ id: FILL, type: 'fill', source: SOURCE, paint: { 'fill-color': color, 'fill-opacity': 0.34 } }, this.beforeLayer());
      if (!this.map.getLayer(LINE)) this.map.addLayer({ id: LINE, type: 'line', source: SOURCE, paint: { 'line-color': '#1d2a36', 'line-opacity': 0.7, 'line-width': 1.2 } }, this.beforeLayer());
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  private remove(): void {
    for (const id of [LINE, FILL]) if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(SOURCE)) this.map.removeSource(SOURCE);
  }

  private open(e: maplibregl.MapMouseEvent): void {
    if (!this.on || !this.map.getLayer(FILL) || this.taken(e.point)) return;
    const id = this.map.queryRenderedFeatures(e.point, { layers: [FILL] })[0]?.properties?.id as string | undefined;
    const r = id ? this.current().find((x) => x.id === id) : undefined;
    if (!r) return;
    this.card?.close();
    this.card = openBottomCard(this.map, reportContent(r), 'Bollettino valanghe', this, () => {
      this.card = null;
    });
  }
}

export function reportContent(r: RegionReport): HTMLElement {
  return h('div', { class: 'avalanche' }, [
    h('strong', { class: 'weather-title' }, [r.name]),
    h('div', { class: 'weather-sub' }, [`Valido da ${fmt(r.validFrom)} a ${fmt(r.validTo)} · pubblicato ${fmt(r.publication)}`]),
    ...r.ratings.map((x) =>
      h('div', { class: 'avalanche-rating' }, [h('i', { style: `background:${LEVELS[x.level].color}` }), h('strong', {}, [x.level ? `${x.level} ${LEVELS[x.level].label}` : LEVELS[0].label]), ` ${x.where}`]),
    ),
    ...(r.problems.length ? [h('h3', {}, ['Problemi']), h('ul', {}, r.problems.map((p) => h('li', {}, [p])))] : []),
    ...r.texts.flatMap((t) => [h('h3', {}, [t.title]), h('p', {}, [t.text])]),
    h('div', { class: 'weather-credit' }, [
      `Fonte: ${warningService(r.id)}, `,
      link(BULLETIN_SITE, 'bollettino ufficiale su valanghe.report'),
      ', ',
      link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
      '. Testi riportati senza modifiche; impaginazione, riassunto dei gradi e colori sulla mappa a cura di Alpine Earth 3D, non ufficiali.',
    ]),
  ]);
}
