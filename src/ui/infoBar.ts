import type { ImagerySource } from '../config/sources';
import { fmt, h } from './dom';

export interface InfoState {
  image: ImagerySource | null;
  terrain: { label: string; detail: string } | null;
  lat: number;
  lng: number;
  groundM: number | null;
  cameraM: number | null;
}

/** Barra in basso: cosa c'è al centro dello schermo. */
export class InfoBar {
  readonly root: HTMLElement;
  private readonly image: HTMLElement;
  private readonly imageMeta: HTMLElement;
  private readonly terrain: HTMLElement;
  private readonly terrainMeta: HTMLElement;
  private readonly where: HTMLElement;
  private readonly whereMeta: HTMLElement;

  constructor() {
    const cell = (label: string, main: HTMLElement, meta: HTMLElement): HTMLElement =>
      h('div', { class: 'info-cell' }, [h('span', { class: 'info-label' }, [label]), main, meta]);
    this.image = h('span', { class: 'info-main' });
    this.imageMeta = h('span', { class: 'info-meta' });
    this.terrain = h('span', { class: 'info-main' });
    this.terrainMeta = h('span', { class: 'info-meta' });
    this.where = h('span', { class: 'info-main num' });
    this.whereMeta = h('span', { class: 'info-meta num' });
    this.root = h('footer', { class: 'infobar', 'aria-live': 'polite' }, [
      cell('Immagine al centro', this.image, this.imageMeta),
      cell('Terreno al centro', this.terrain, this.terrainMeta),
      cell('Posizione', this.where, this.whereMeta),
    ]);
  }

  update(s: InfoState): void {
    this.image.textContent = s.image ? s.image.label : 'Nessuna immagine';
    this.imageMeta.textContent = s.image
      ? `${fmt.res(s.image.resolutionM)}, ${s.image.date ?? 'data non indicata'}`
      : 'Nessuna fonte copre questo punto';
    this.terrain.textContent = s.terrain ? s.terrain.label : 'In caricamento';
    this.terrainMeta.textContent = s.terrain ? s.terrain.detail : '';
    this.where.textContent = s.groundM === null ? fmt.coord(s.lat, s.lng) : `${fmt.m(s.groundM)} s.l.m.`;
    this.whereMeta.textContent =
      `${fmt.coord(s.lat, s.lng)}` + (s.cameraM === null ? '' : `, camera a ${fmt.m(s.cameraM)}`);
  }
}
