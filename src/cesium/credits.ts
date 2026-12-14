import type { Credit, Scene } from 'cesium';
import { shortCredits } from '../map/credits';
import { h } from '../ui/dom';

/** Campi interni di Cesium: i crediti raccolti nel fotogramma (non API pubblica, come per le misure in main.ts). */
interface FrameCredits {
  _currentFrameCredits: { screenCredits: { values: { credit: Credit }[] }; lightboxCredits: { values: { credit: Credit }[] } };
  /** Logo di Cesium (o di Cesium ion), aggiunto da Cesium a ogni fotogramma. */
  _currentCesiumCredit?: Credit;
}

/**
 * Attribuzioni della vista Cesium come in MapLibre (`src/ui/credits.ts`): riga breve sempre visibile con i titolari
 * delle fonti, un clic apre l'elenco completo con licenze e collegamenti. I crediti si leggono da quelli che Cesium
 * raccoglie a ogni fotogramma (fonti davvero disegnate: terreno, foto, 3D Tiles); il contenitore predefinito di Cesium
 * resta nascosto. I loghi (Cesium ion, Google Maps) restano sempre in vista a sinistra: i termini li chiedono.
 */
export class CesiumCredits {
  /** Contenitore nascosto da passare a `Viewer({ creditContainer })`. */
  static readonly hiddenContainer = (): HTMLElement => h('div', { hidden: true });

  readonly root: HTMLElement;
  private readonly logos = h('span', { class: 'credits-logos' });
  private readonly owners = h('span', { class: 'credits-owners' });
  private readonly full = h('ul', { id: 'credits-full', class: 'credits-full', hidden: true });
  private readonly line: HTMLButtonElement;
  private last = '';

  constructor(private readonly scene: Scene) {
    this.line = h('button', { type: 'button', class: 'credits-short', 'aria-expanded': 'false', 'aria-controls': 'credits-full', title: 'Elenco completo delle fonti e delle licenze' }, [this.owners]);
    this.line.addEventListener('click', () => this.setOpen(this.full.hidden !== false));
    this.root = h('div', { class: 'ae3d-credits cesium-attrib' }, [this.full, h('div', { class: 'credits-row' }, [this.logos, this.line])]);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.full.hidden === false) this.setOpen(false);
    });
    scene.postRender.addEventListener(this.throttled());
  }

  setOpen(open: boolean): void {
    this.full.hidden = !open;
    this.line.setAttribute('aria-expanded', String(open));
  }

  /** Al più una lettura ogni 600 ms: i crediti cambiano solo quando arrivano nuove tessere. */
  private throttled(): () => void {
    let next = 0;
    return () => {
      const now = performance.now();
      if (now < next) return;
      next = now + 600;
      this.update();
    };
  }

  private update(): void {
    const display = (this.scene as unknown as { frameState: { creditDisplay: FrameCredits } }).frameState.creditDisplay;
    const c = display._currentFrameCredits;
    const all = [...(display._currentCesiumCredit ? [display._currentCesiumCredit] : []), ...[...c.screenCredits.values, ...c.lightboxCredits.values].map((e) => e.credit)];
    const logos = all.filter((x) => /<img/i.test(x.html));
    const text = all.filter((x) => !/<img/i.test(x.html)).map((x) => x.html);
    const list = [...new Set(text)];
    const key = `${logos.map((l) => l.html).join('|')}\n${list.join('\n')}`;
    if (key === this.last) return;
    this.last = key;
    this.logos.replaceChildren(
      ...logos.map((l) => {
        const el = h('span', { class: 'credits-logo' });
        el.innerHTML = l.html; // HTML dei crediti di Cesium e dei servizi usati
        return el;
      }),
    );
    this.owners.textContent = `© ${shortCredits(list).map((s) => s.text).join(' · ')}`;
    this.full.replaceChildren(
      ...list.map((html) => {
        const li = h('li');
        li.innerHTML = html;
        return li;
      }),
    );
  }
}
