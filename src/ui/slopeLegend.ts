import { slopeById, type SlopePalette } from '../config/slopePalettes';
import { cssSlopeColor } from '../dem/slope';
import { h } from './dom';

/** Larghezza in gradi dell'ultima classe (aperta) nella legenda. */
const OPEN_CLASS_DEG = 15;

/** Limite inferiore della classe i (0 per la prima). */
const lowerBound = (p: SlopePalette, i: number): number => (i ? p.classes[i - 1].until ?? 0 : 0);

/** Gradi coperti da ogni classe: la legenda è larga in proporzione, così le tacche stanno al posto giusto. */
function classSpans(p: SlopePalette): number[] {
  return p.classes.map((c, i) => (c.until ?? lowerBound(p, i) + OPEN_CLASS_DEG) - lowerBound(p, i));
}

/** Colonne della legenda e delle tacche: le stesse, perché le tacche cadono sui limiti delle classi. */
const columns = (p: SlopePalette): string => classSpans(p).join('fr ') + 'fr';

/** Striscia dei colori di `p`: `legend` = quella grande, letta come immagine con le classi. */
function strip(p: SlopePalette): HTMLElement {
  const el = h('div', { class: 'slope-strip' });
  el.style.setProperty('grid-template-columns', columns(p));
  el.append(
    ...p.classes.map((c) => {
      const s = h('span', { class: 'slope-class' });
      s.style.background = cssSlopeColor(c);
      return s;
    }),
  );
  const classes = p.classes.map((c, i) => (c.until ? `da ${lowerBound(p, i)}° a ${c.until}°` : `da ${lowerBound(p, i)}° in su`));
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `Classi: ${classes.join(', ')}`);
  return el;
}

/**
 * Legenda compatta accanto a Livelli, con pulsante per alternare le due colorazioni.
 */
export class SlopeLegend {
  readonly root: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly ticks: HTMLElement;
  private readonly toggle: HTMLButtonElement;

  constructor(
    private current: string,
    private readonly onChange: (id: string) => void,
  ) {
    this.strip = h('div');
    this.ticks = h('div', { class: 'slope-ticks' });
    this.toggle = h('button', { type: 'button', class: 'slope-palette-toggle', onclick: () => {
      this.current = this.current === 'soglie' ? 'classica' : 'soglie';
      this.render();
      this.onChange(this.current);
    } });
    this.root = h('section', { class: 'slope-legend', 'aria-label': 'Pendenze', hidden: true }, [
      this.toggle,
      h('div', { class: 'slope-scale' }, [this.strip, this.ticks]),
    ]);
    this.render();
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
  }

  setPalette(id: string): void {
    this.current = id;
    this.render();
  }

  private render(): void {
    const p = slopeById(this.current);
    this.toggle.textContent = this.current === 'soglie' ? '>30° ⇄' : 'Pendenza ⇄';
    this.toggle.setAttribute('aria-label', this.current === 'soglie' ? 'Colorazione oltre 30 gradi: passa a Pendenza' : 'Colorazione Pendenza: passa a oltre 30 gradi');
    this.strip.replaceChildren(strip(p));
    this.ticks.style.setProperty('grid-template-columns', columns(p));
    // Ogni cella porta il limite inferiore della sua classe, al bordo sinistro: è la tacca.
    // Quelle delle classi da 5° sono "minori": negli schermi stretti si sovrapporrebbero.
    this.ticks.replaceChildren(
      ...p.classes.map((_, i) => {
        const last = i === p.classes.length - 1;
        return h('span', { 'data-minor': !last && classSpans(p)[i] < 10 ? '' : undefined }, [`${lowerBound(p, i)}°${last ? '+' : ''}`]);
      }),
    );
  }
}
