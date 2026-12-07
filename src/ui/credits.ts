import type { IControl, Map as MapLibreMap } from 'maplibre-gl';
import { activeAttributions, shortCredits, splitCredit, type CreditSource, type LngLatBox } from '../map/credits';
import { h } from './dom';

/**
 * Attribuzioni al posto di quelle di MapLibre: una riga breve sempre visibile con i titolari delle
 * fonti presenti nella vista, e l'elenco completo (licenze e collegamenti) dietro "ⓘ Fonti".
 * Usa le classi del controllo di MapLibre, così posizione e stile restano quelli della striscia.
 */
export class CreditsControl implements IControl {
  private map?: MapLibreMap;
  private readonly root: HTMLElement;
  private readonly line: HTMLElement;
  private readonly full: HTMLElement;
  private readonly more: HTMLButtonElement;
  private last = '';

  /**
   * @param extra attribuzioni sempre presenti (es. la ricerca)
   * @param areas riquadri delle parti di un'attribuzione composta (terreno)
   */
  constructor(
    private readonly extra: string[] = [],
    private readonly areas: { test: RegExp; bounds: LngLatBox }[] = [],
  ) {
    this.line = h('span', { class: 'credits-short' });
    this.more = h('button', { type: 'button', class: 'credits-more', 'aria-expanded': 'false', 'aria-controls': 'credits-full' }, ['ⓘ Fonti']);
    this.more.addEventListener('click', () => this.setOpen(this.full.hidden !== false));
    this.full = h('ul', { id: 'credits-full', class: 'credits-full', hidden: true });
    this.root = h('div', { class: 'maplibregl-ctrl maplibregl-ctrl-attrib ae3d-credits' }, [
      this.full,
      h('div', { class: 'credits-line' }, [this.line, this.more]),
    ]);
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
    this.more.setAttribute('aria-expanded', String(open));
  }

  /** Sorgenti usate da strati visibili (e dal terreno), le più in alto prima. */
  private sources(): CreditSource[] {
    const map = this.map!;
    const style = map.getStyle();
    if (!style) return [];
    const ids: string[] = [];
    for (const l of [...style.layers].reverse()) {
      if (!('source' in l) || typeof l.source !== 'string' || l.layout?.visibility === 'none') continue;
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
    const list = [...activeAttributions(this.sources(), view), ...this.extra];
    const key = list.join('\n');
    if (key === this.last) return;
    this.last = key;
    const short = shortCredits(list);
    this.line.replaceChildren(
      '© ',
      ...short.flatMap((c, i) => [
        ...(i ? [' · '] : []),
        c.href ? h('a', { href: c.href, target: '_blank', rel: 'noopener' }, [c.text]) : c.text,
      ]),
    );
    const items = list.map((html) => {
      const li = h('li');
      // HTML delle attribuzioni: solo dal catalogo del sito e dai TileJSON dei servizi usati.
      li.innerHTML = html;
      return li;
    });
    this.full.replaceChildren(...items);
  };
}
