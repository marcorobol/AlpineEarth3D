import type { ImagerySource, TerrainSource } from '../config/sources';

export interface PanelCallbacks {
  onToggleImagery(id: string, visible: boolean): void;
  onToggleHillshade(visible: boolean): void;
  onResetView(): void;
}

const STATUS_LABEL: Record<string, string> = {
  verified: 'verificata',
  partial: 'verifica parziale',
  unverified: 'non verificata',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function sourceMeta(s: ImagerySource | TerrainSource): string {
  const parts: string[] = [];
  if (s.declaredResolutionM !== undefined) parts.push(`dichiarata ${s.declaredResolutionM} m`);
  if (s.acquisition) parts.push(s.acquisition);
  parts.push(s.license);
  return parts.join(' · ');
}

export class Panel {
  readonly root: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly errors = new Map<string, number>();

  constructor(
    container: HTMLElement,
    terrain: TerrainSource,
    imagery: ImagerySource[],
    visible: string[],
    hillshade: boolean,
    cb: PanelCallbacks,
  ) {
    this.banner = el('div', { className: 'banner', hidden: true });
    this.stats = el('dl', { className: 'stats' });

    const list = el('ul', { className: 'sources' });
    for (const s of imagery) {
      const input = el('input', { type: 'checkbox', checked: visible.includes(s.id) });
      input.addEventListener('change', () => cb.onToggleImagery(s.id, input.checked));
      list.append(
        el('li', {}, [
          el('label', {}, [
            input,
            el('span', { className: 'name' }, [s.label]),
            el('span', { className: `badge ${s.status}`, title: s.notes ?? '' }, [STATUS_LABEL[s.status]]),
          ]),
          el('div', { className: 'meta' }, [sourceMeta(s)]),
        ]),
      );
    }

    const hs = el('input', { type: 'checkbox', checked: hillshade });
    hs.addEventListener('change', () => cb.onToggleHillshade(hs.checked));
    const reset = el('button', { type: 'button', textContent: 'Vista iniziale (Sella)' });
    reset.addEventListener('click', cb.onResetView);

    this.root = el('aside', { className: 'panel' }, [
      el('h1', {}, ['Alpine Earth 3D']),
      el('p', { className: 'sub' }, ['Prototipo · Sella/Sassolungo · terreno senza esagerazione']),
      this.banner,
      el('h2', {}, ['Immagini (reali)']),
      list,
      el('p', { className: 'hint' }, [
        'Ordine: Sentinel-2 sotto, poi Trentino 2015, poi Alto Adige (trasparenti fuori copertura). ' +
          'Dove nessuna fonte copre l’area resta lo sfondo grigio: nessuna immagine inventata.',
      ]),
      el('h2', {}, ['Terreno']),
      el('label', { className: 'row' }, [hs, ' Hillshade']),
      el('div', { className: 'meta' }, [`${terrain.label} · ${sourceMeta(terrain)}`]),
      el('div', { className: 'meta warn' }, [terrain.notes ?? '']),
      el('h2', {}, ['Misure']),
      this.stats,
      reset,
    ]);
    container.append(this.root);
  }

  setStats(rows: [string, string][]): void {
    this.stats.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, [k]), el('dd', {}, [v])]));
  }

  reportError(sourceLabel: string): void {
    this.errors.set(sourceLabel, (this.errors.get(sourceLabel) ?? 0) + 1);
    const text = [...this.errors].map(([k, n]) => `${k}: ${n} tessere non caricate`).join(' · ');
    this.banner.textContent = `Errori di caricamento — ${text}`;
    this.banner.hidden = false;
  }
}
