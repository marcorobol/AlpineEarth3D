import { PLACES, type Place } from '../config/sources';
import { entryFromPlace, entryFromResult, entryTarget, type HistoryEntry, type PlaceHistory } from '../search/history';
import type { SearchResult } from '../search/photon';
import { h, svg } from './dom';
import { ICON } from './icons';

export interface PlaceTitleCallbacks {
  /** Vola al risultato scelto. */
  onPick(r: SearchResult | Place): void;
  /** Suggerimenti per il testo digitato; può fallire (rete): restano i luoghi del prototipo. */
  search(q: string, signal: AbortSignal): Promise<SearchResult[]>;
  /** Ripiego su richiesta esplicita (Invio) quando `search` non risponde: un servizio che non ammette suggerimenti. */
  searchOnSubmit?(q: string, signal: AbortSignal): Promise<SearchResult[]>;
}

/** Voce della lista: `saved` se sta nella cronologia (si può rimuovere). */
type Item = { entry: HistoryEntry; saved: boolean };

/** Dopo un errore dei suggerimenti non si richiedono per 5 minuti: si cerca con Invio. */
const SUGGEST_PAUSE_MS = 5 * 60_000;

/** Confronto senza maiuscole né accenti: "boe" trova "Boè". */
const norm = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Titolo in alto a sinistra: il nome della località al centro della vista, l'elemento tipografico
 * forte dell'interfaccia. Cliccandolo (o con "/") diventa un campo di ricerca con suggerimenti.
 * A campo vuoto la lista è la cronologia dei luoghi scelti (la più recente in cima); ogni voce ha "×"
 * per rimuoverla, da tastiera Maiusc+Canc sulla voce evidenziata.
 */
export class PlaceTitle {
  readonly root: HTMLElement;
  private readonly name: HTMLElement;
  private readonly meta: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private items: Item[] = [];
  private active = -1;
  private timer = 0;
  private pending: AbortController | null = null;

  constructor(
    private readonly cb: PlaceTitleCallbacks,
    private readonly history: PlaceHistory,
  ) {
    this.name = h('span', { class: 'place-name' });
    this.meta = h('span', { class: 'place-meta' });
    this.button = h('button', { class: 'place-button', type: 'button', 'aria-label': 'Cerca un luogo', title: 'Cerca un luogo ( / )' }, [
      this.name,
      svg(ICON.search),
    ]);
    this.input = h('input', {
      class: 'place-input',
      type: 'search',
      placeholder: 'Cerca un luogo…',
      autocomplete: 'off',
      spellcheck: false,
      role: 'combobox',
      'aria-expanded': 'false',
      'aria-controls': 'place-results',
      'aria-autocomplete': 'list',
      hidden: true,
    });
    this.list = h('ul', { id: 'place-results', class: 'place-list', role: 'listbox', 'aria-label': 'Risultati', hidden: true });
    this.status = h('p', { class: 'place-status', role: 'status', 'aria-live': 'polite' });

    this.button.addEventListener('click', () => this.openSearch());
    this.input.addEventListener('input', () => this.onInput());
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerdown', (e) => !this.root.contains(e.target as Node) && this.closeSearch());
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !t.closest('input, textarea, select')) {
        e.preventDefault();
        this.openSearch();
      }
    });
    this.root = h('header', { class: 'place' }, [this.button, this.input, this.meta, this.list]);
    this.list.after(this.status);
  }

  /** Nome della località mostrata (vuoto finché non arrivano i nomi della vista). */
  get placeName(): string {
    return this.name.textContent?.trim() ?? '';
  }

  /** Località mostrata quando non si sta cercando. */
  set(place: { name: string; meta: string }): void {
    this.name.textContent = place.name;
    this.meta.textContent = place.meta;
  }

  private openSearch(): void {
    this.button.hidden = true;
    this.meta.hidden = true;
    this.input.hidden = false;
    this.input.value = '';
    this.input.focus();
    this.render(this.recent(), '');
  }

  /** Cronologia intera, per il campo vuoto. */
  private recent(): Item[] {
    return this.history.entries().map((entry) => ({ entry, saved: true }));
  }

  /** Voci locali per il testo digitato: cronologia, poi i luoghi del prototipo non più in cronologia. */
  private local(q: string): Item[] {
    const saved = this.recent().filter((it) => norm(it.entry.name).includes(norm(q)));
    const presets = PLACES.filter((p) => norm(p.name).includes(norm(q)))
      .map(entryFromPlace)
      .filter((e) => !saved.some((it) => it.entry.id === e.id))
      .map((entry): Item => ({ entry, saved: false }));
    return [...saved, ...presets];
  }

  private closeSearch(): void {
    if (this.input.hidden) return;
    clearTimeout(this.timer);
    this.pending?.abort();
    this.input.hidden = true;
    this.list.hidden = true;
    this.status.textContent = '';
    this.input.setAttribute('aria-expanded', 'false');
    this.button.hidden = false;
    this.meta.hidden = false;
  }

  /**
   * Testo i cui risultati remoti sono in lista (Invio allora sceglie la voce); frecce usate dopo l'ultimo tasto;
   * fino a quando non chiedere suggerimenti dopo un errore (il servizio fermo farebbe attendere a ogni parola).
   */
  private shownQuery = '';
  private arrowUsed = false;
  private suggestPausedUntil = 0;

  private async submitSearch(q: string): Promise<void> {
    const presets = this.local(q);
    clearTimeout(this.timer);
    this.pending?.abort();
    const ctrl = new AbortController();
    this.pending = ctrl;
    this.render(presets, 'Ricerca…');
    try {
      const found = await this.cb.searchOnSubmit!(q, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const remote = found.filter((r) => !presets.some((p) => norm(p.entry.name) === norm(r.name))).map((r): Item => ({ entry: entryFromResult(r), saved: false }));
      const all = [...presets, ...remote];
      this.shownQuery = q;
      this.render(all, all.length ? '' : `Nessun luogo trovato per “${q}”.`);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      this.render(presets, 'Ricerca non disponibile al momento: restano i luoghi salvati.');
      console.warn('[ricerca, ripiego]', err instanceof Error ? err.message : err);
    }
  }

  private onInput(): void {
    this.arrowUsed = false;
    this.shownQuery = '';
    const q = this.input.value.trim();
    const presets = q ? this.local(q) : this.recent();
    clearTimeout(this.timer);
    this.pending?.abort();
    if (q.length < 2) {
      this.render(presets, '');
      return;
    }
    if (this.cb.searchOnSubmit && Date.now() < this.suggestPausedUntil) {
      this.render(presets, 'Premi Invio per cercare.');
      return;
    }
    this.render(presets, this.cb.searchOnSubmit ? 'Ricerca… (Invio per cercare subito)' : 'Ricerca…');
    // Attesa breve: una richiesta per pausa di battitura, non per tasto (uso corretto del servizio).
    this.timer = window.setTimeout(async () => {
      const ctrl = new AbortController();
      this.pending = ctrl;
      try {
        const found = await this.cb.search(q, ctrl.signal);
        if (ctrl.signal.aborted) return;
        const remote = found
          .filter((r) => !presets.some((p) => norm(p.entry.name) === norm(r.name)))
          .map((r): Item => ({ entry: entryFromResult(r), saved: false }));
        const all = [...presets, ...remote];
        this.shownQuery = q;
        this.render(all, all.length ? '' : `Nessun luogo trovato per “${q}”.`);
      } catch (err) {
        if (ctrl.signal.aborted) return;
        this.suggestPausedUntil = Date.now() + SUGGEST_PAUSE_MS;
        this.render(
          presets,
          this.cb.searchOnSubmit ? 'Suggerimenti non disponibili al momento: premi Invio per cercare.' : 'Ricerca non disponibile al momento: restano i luoghi salvati.',
        );
        console.warn('[ricerca]', err instanceof Error ? err.message : err);
      }
    }, 280);
  }

  private render(items: Item[], status: string): void {
    this.items = items;
    this.active = items.length ? 0 : -1;
    this.list.setAttribute('aria-label', items.length && items.every((it) => it.saved) ? 'Cronologia dei luoghi' : 'Risultati');
    this.list.replaceChildren(
      ...items.map((it, i) =>
        h('li', { id: `place-opt-${i}`, role: 'option', 'aria-selected': i === this.active ? 'true' : 'false' }, [
          h('button', { class: 'pl-pick', type: 'button', tabindex: -1, onclick: () => this.pick(i) }, [
            h('span', { class: 'pl-name' }, [it.entry.name]),
            h('span', { class: 'pl-group' }, [it.entry.detail]),
          ]),
          it.saved &&
            h(
              'button',
              {
                class: 'pl-remove',
                type: 'button',
                tabindex: -1,
                'aria-label': `Rimuovi dalla cronologia: ${it.entry.name}`,
                title: 'Rimuovi dalla cronologia',
                // Il campo resta a fuoco: la lista non si chiude e la tastiera del telefono resta aperta.
                onpointerdown: (e: PointerEvent) => e.preventDefault(),
                onclick: () => this.forget(i),
              },
              [svg(ICON.close)],
            ),
        ]),
      ),
    );
    this.list.hidden = !items.length;
    this.status.textContent = status;
    this.input.setAttribute('aria-expanded', items.length ? 'true' : 'false');
    this.highlight();
  }

  private highlight(): void {
    this.list.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', i === this.active ? 'true' : 'false'));
    if (this.active >= 0) {
      this.input.setAttribute('aria-activedescendant', `place-opt-${this.active}`);
      this.list.children[this.active]?.scrollIntoView({ block: 'nearest' });
    } else this.input.removeAttribute('aria-activedescendant');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.closeSearch();
      this.button.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.items.length) return;
      this.arrowUsed = true;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      this.active = (this.active + d + this.items.length) % this.items.length;
      this.highlight();
    } else if (e.key === 'Delete' && e.shiftKey && this.items[this.active]?.saved) {
      e.preventDefault();
      this.forget(this.active);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const q = this.input.value.trim();
      // Invio prima che arrivino i suggerimenti (o se sono falliti) cerca subito; con i risultati in lista, o dopo
      // aver scelto con le frecce, apre la voce evidenziata.
      if (this.cb.searchOnSubmit && q.length >= 2 && this.shownQuery !== q && !this.arrowUsed) void this.submitSearch(q);
      else if (this.active >= 0) this.pick(this.active);
    }
  }

  private pick(i: number): void {
    const it = this.items[i];
    if (!it) return;
    this.closeSearch();
    this.history.add(it.entry);
    this.set({ name: it.entry.name, meta: it.entry.detail });
    this.cb.onPick(entryTarget(it.entry, PLACES));
  }

  /** Toglie la voce dalla cronologia senza spostare la mappa; la lista resta aperta. */
  private forget(i: number): void {
    const it = this.items[i];
    if (!it?.saved) return;
    this.history.remove(it.entry.id);
    const keep = this.active;
    const status = this.status.textContent ?? '';
    this.render(
      this.items.filter((x) => x !== it),
      status,
    );
    this.active = this.items.length ? Math.min(keep, this.items.length - 1) : -1;
    this.highlight();
    this.input.focus();
  }
}
