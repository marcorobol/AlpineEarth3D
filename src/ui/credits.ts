import type { IControl, Map as MapLibreMap } from 'maplibre-gl';
import { activeAttributions, isHelperLayer, shortCredits, splitCredit, type CreditSource, type LngLatBox } from '../map/credits';
import { h } from './dom';

/** Un titolare della riga ridotta: il nome com'è, o il testo da riconoscere e il nome breve da mostrare. */
export type CompactCredit = string | readonly [RegExp, string];

export function compactOwners(present: readonly string[], only: readonly CompactCredit[]): string[] {
  return only.flatMap((rule) => (typeof rule === 'string' ? (present.includes(rule) ? [rule] : []) : present.some((text) => rule[0].test(text)) ? [rule[1]] : []));
}

/**
 * Attribuzioni al posto di quelle di MapLibre: il testo breve sempre visibile, a tutta larghezza, con i titolari
 * delle fonti presenti nella vista; un clic (o Invio) sul testo apre l'elenco completo, dove licenze e collegamenti
 * sono cliccabili. Nel testo breve non ci sono link: il clic serve ad aprire l'elenco.
 * Usa le classi del controllo di MapLibre, così posizione e stile restano quelli della striscia.
 */
export class CreditsControl implements IControl {
  private map?: MapLibreMap;
  private readonly root: HTMLElement;
  private readonly line: HTMLElement;
  private readonly full: HTMLElement;
  private last = '';
  /** Riga breve ridotta a questi titolari (gli altri restano nell'elenco completo, a un tocco). */
  private only: CompactCredit[] | null = null;
  /** Nomi di foto e terreno al centro, in testa alla riga breve (sempre visibili). */
  private readonly here = h('span', { class: 'credits-here' });
  private readonly owners = h('span', { class: 'credits-owners' });
  /** Prima voce dell'elenco completo: foto e terreno al centro, con i dettagli. */
  private readonly center = h('li', { class: 'credits-center' });

  /**
   * @param extra attribuzioni sempre presenti (es. la ricerca)
   * @param areas riquadri delle parti di un'attribuzione composta (terreno)
   * @param inUse per una sorgente (o parte del terreno), se si vede davvero; undefined = decidono riquadro e zoom
   */
  constructor(
    private readonly extra: string[] = [],
    private readonly areas: { test: RegExp; bounds: LngLatBox }[] = [],
    private readonly inUse: (map: MapLibreMap, s: CreditSource) => boolean | undefined = () => undefined,
  ) {
    this.line = h('button', { type: 'button', class: 'credits-short', 'aria-expanded': 'false', 'aria-controls': 'credits-full', title: 'Elenco completo delle fonti e delle licenze' }, [this.here, this.owners]);
    this.line.addEventListener('click', () => this.setOpen(this.full.hidden !== false));
    this.full = h('ul', { id: 'credits-full', class: 'credits-full', hidden: true });
    this.root = h('div', { class: 'maplibregl-ctrl maplibregl-ctrl-attrib ae3d-credits' }, [this.full, this.line]);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.full.hidden === false) this.setOpen(false);
    });
  }

  onAdd(map: MapLibreMap): HTMLElement {
    this.map = map;
    for (const ev of ['moveend', 'styledata', 'sourcedata', 'terrain'] as const) map.on(ev, this.update);
    this.update();
    return this.root;
  }

  onRemove(): void {
    for (const ev of ['moveend', 'styledata', 'sourcedata', 'terrain'] as const) this.map?.off(ev, this.update);
    this.root.remove();
  }

  setOpen(open: boolean): void {
    this.full.hidden = !open;
    this.line.setAttribute('aria-expanded', String(open));
  }

  /** Sorgenti usate da strati visibili (e dal terreno), le più in alto prima. */
  private sources(): CreditSource[] {
    const map = this.map!;
    const style = map.getStyle();
    if (!style) return [];
    const ids: string[] = [];
    for (const l of [...style.layers].reverse()) {
      if (!('source' in l) || typeof l.source !== 'string' || l.layout?.visibility === 'none' || isHelperLayer(l)) continue;
      if (!ids.includes(l.source)) ids.push(l.source);
    }
    const terrain = style.terrain?.source;
    if (terrain && !ids.includes(terrain)) ids.push(terrain);
    // Fotografie e terreno prima, nomi (vettoriali) in fondo.
    const vector = (id: string) => style.sources[id]?.type === 'vector';
    ids.sort((a, b) => Number(vector(a)) - Number(vector(b)));
    return ids.flatMap((id) => {
      const spec = style.sources[id] as { type: string; attribution?: string; bounds?: LngLatBox; minzoom?: number; tileSize?: number };
      // Le sorgenti da TileJSON (nomi) hanno l'attribuzione solo sull'oggetto sorgente caricato.
      const src = map.getSource(id) as { attribution?: string } | undefined;
      const c: CreditSource = { id, type: spec.type, attribution: spec.attribution ?? src?.attribution, bounds: spec.bounds, minzoom: spec.minzoom, tileSize: spec.tileSize };
      return spec.type === 'raster-dem' ? splitCredit(c, this.areas) : [c];
    });
  }

  private readonly update = (): void => {
    if (!this.map) return;
    const b = this.map.getBounds();
    const view = { bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] as LngLatBox, zoom: this.map.getZoom() };
    const map = this.map;
    const list = [...activeAttributions(this.sources(), view, (s) => this.inUse(map, s)), ...this.extra];
    const key = list.join('\n');
    if (key === this.last) return;
    this.last = key;
    const short = shortCredits(list);
    const only = this.only;
    this.owners.textContent = only ? `© ${compactOwners(short.map((c) => c.text), only).join(' · ')} ⓘ` : `© ${short.map((c) => c.text).join(' · ')}`;
    const items = list.map((html) => {
      const li = h('li');
      // HTML delle attribuzioni: solo dal catalogo del sito e dai TileJSON dei servizi usati.
      li.innerHTML = html;
      return li;
    });
    this.full.replaceChildren(...(this.center.textContent ? [this.center] : []), ...items);
  };

  /** Foto e terreno al centro: `short` (nomi) nella riga breve, `full` (con i dettagli) in testa all'elenco. */
  setCompact(only: CompactCredit[] | null): void {
    this.only = only;
    this.root.classList.toggle('compact', only !== null);
    this.last = '';
    this.update();
  }

  setCenter(short: string, full: string): void {
    this.here.textContent = short;
    this.here.hidden = !short;
    this.center.textContent = full;
    if (this.center.isConnected || !full) return;
    this.full.prepend(this.center);
  }
}
