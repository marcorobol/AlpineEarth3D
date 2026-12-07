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

const OPEN_KEY = 'ae3d-infobar-open';

/**
 * Barra in basso: cosa c'è al centro dello schermo. Di base una riga (immagine · terreno · quota);
 * toccandola si aprono i dettagli (date, origine del terreno, coordinate, camera). La scelta resta.
 */
export class InfoBar {
  readonly root: HTMLElement;
  private readonly image: HTMLElement;
  private readonly imageMeta: HTMLElement;
  private readonly terrain: HTMLElement;
  private readonly terrainMeta: HTMLElement;
  private readonly where: HTMLElement;
  private readonly whereMeta: HTMLElement;
  private readonly sumImage: HTMLElement;
  private readonly sumTerrain: HTMLElement;
  private readonly sumWhere: HTMLElement;

  constructor() {
    const cell = (label: string, main: HTMLElement, meta: HTMLElement): HTMLElement =>
      h('div', { class: 'info-cell' }, [h('span', { class: 'info-label' }, [label]), main, meta]);
    this.image = h('span', { class: 'info-main' });
    this.imageMeta = h('span', { class: 'info-meta' });
    this.terrain = h('span', { class: 'info-main' });
    this.terrainMeta = h('span', { class: 'info-meta' });
    this.where = h('span', { class: 'info-main num' });
    this.whereMeta = h('span', { class: 'info-meta num' });
    this.sumImage = h('span', { class: 'info-sum info-sum-image' });
    this.sumTerrain = h('span', { class: 'info-sum info-sum-terrain' });
    this.sumWhere = h('span', { class: 'info-sum info-sum-where num' });
    const summary = h('div', { class: 'info-summary' }, [this.sumImage, this.sumTerrain, this.sumWhere]);
    this.root = h('footer', { class: 'infobar', 'aria-live': 'polite', role: 'button', tabIndex: 0, title: 'Mostra o nascondi i dettagli' }, [
      summary,
      cell('Immagine al centro', this.image, this.imageMeta),
      cell('Terreno al centro', this.terrain, this.terrainMeta),
      cell('Posizione', this.where, this.whereMeta),
    ]);
    // I collegamenti dentro la barra non ci sono: tutto il riquadro apre e chiude.
    this.root.addEventListener('click', () => this.setOpen(this.root.classList.contains('compact')));
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.setOpen(this.root.classList.contains('compact'));
      }
    });
    this.setOpen(localStorage.getItem(OPEN_KEY) === '1');
  }

  setOpen(open: boolean): void {
    this.root.classList.toggle('compact', !open);
    this.root.setAttribute('aria-expanded', String(open));
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  }

  update(s: InfoState): void {
    this.image.textContent = s.image ? s.image.label : 'Nessuna immagine';
    this.imageMeta.textContent = s.image
      ? `${s.image.resolutionM === undefined ? 'risoluzione variabile' : fmt.res(s.image.resolutionM)}, ${s.image.date ?? 'data non indicata'}`
      : 'Nessuna fonte copre questo punto';
    this.terrain.textContent = s.terrain ? s.terrain.label : 'In caricamento';
    this.terrainMeta.textContent = s.terrain ? s.terrain.detail : '';
    this.where.textContent = s.groundM === null ? fmt.coord(s.lat, s.lng) : `${fmt.m(s.groundM)} s.l.m.`;
    this.sumImage.textContent = s.image ? (s.image.resolutionM === undefined ? s.image.label : `${s.image.label} · ${fmt.res(s.image.resolutionM)}`) : 'Nessuna immagine';
    this.sumTerrain.textContent = s.terrain ? s.terrain.label : 'Terreno in caricamento';
    this.sumWhere.textContent = s.groundM === null ? '' : `${fmt.m(s.groundM)} s.l.m.`;
    this.whereMeta.textContent =
      `${fmt.coord(s.lat, s.lng)}` + (s.cameraM === null ? '' : `, camera a ${fmt.m(s.cameraM)}`);
  }
}
