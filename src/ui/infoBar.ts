import type { ImagerySource } from '../config/sources';
import { fmt, h } from './dom';

export interface InfoState {
  image: ImagerySource | null;
  terrain: { label: string; detail: string } | null;
}

const OPEN_KEY = 'ae3d-infobar-open';

/**
 * Barra in basso: cosa c'è al centro dello schermo. Di base una riga (immagine · terreno);
 * toccandola si aprono i dettagli (date, origine del terreno). La scelta resta.
 * Senza "Posizione" (quota, coordinate, camera) dal 2026-12-11: grafica più pulita; la vista si condivide con il
 * pulsante della colonna a destra.
 */
export class InfoBar {
  readonly root: HTMLElement;
  private readonly image: HTMLElement;
  private readonly imageMeta: HTMLElement;
  private readonly terrain: HTMLElement;
  private readonly terrainMeta: HTMLElement;
  private readonly sumImage: HTMLElement;
  private readonly sumTerrain: HTMLElement;

  constructor() {
    const cell = (label: string, main: HTMLElement, meta: HTMLElement): HTMLElement =>
      h('div', { class: 'info-cell' }, [h('span', { class: 'info-label' }, [label]), main, meta]);
    this.image = h('span', { class: 'info-main' });
    this.imageMeta = h('span', { class: 'info-meta' });
    this.terrain = h('span', { class: 'info-main' });
    this.terrainMeta = h('span', { class: 'info-meta' });
    this.sumImage = h('span', { class: 'info-sum info-sum-image' });
    this.sumTerrain = h('span', { class: 'info-sum info-sum-terrain' });
    const summary = h('div', { class: 'info-summary' }, [this.sumImage, this.sumTerrain]);
    this.root = h('footer', { class: 'infobar', 'aria-live': 'polite', role: 'button', tabIndex: 0, title: 'Mostra o nascondi i dettagli' }, [
      summary,
      cell('Immagine al centro', this.image, this.imageMeta),
      cell('Terreno al centro', this.terrain, this.terrainMeta),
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
    this.sumImage.textContent = s.image ? (s.image.resolutionM === undefined ? s.image.label : `${s.image.label} · ${fmt.res(s.image.resolutionM)}`) : 'Nessuna immagine';
    this.sumTerrain.textContent = s.terrain ? s.terrain.label : 'Terreno in caricamento';
  }
}
