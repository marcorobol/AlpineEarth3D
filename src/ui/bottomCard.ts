import type * as maplibregl from 'maplibre-gl';
import { h } from './dom';
import { dragToClose } from './dragToClose';

/** Evento sul `document` quando si apre una scheda: le altre schede si chiudono (ne sta aperta una sola). */
export const CARD_OPEN_EVENT = 'ae3d:card-open';

export interface OpenCard {
  /** L'elemento della scheda (per misurare lo spazio libero della mappa). */
  el: HTMLElement;
  /** Chiude e rimuove la scheda (anche se un'altra l'ha già sostituita). */
  close(): void;
}

/**
 * Scheda fissa della mappa: riquadro a sinistra, o foglio in basso sul telefono (stili `.route-card`), con maniglia
 * da trascinare giù e pulsante di chiusura. Comune agli itinerari (Camptocamp, skitour.fr) e alle attività (Strava e
 * importate), così nessuna copre la mappa come un fumetto sul punto del clic. `owner` identifica chi l'ha aperta:
 * l'evento `CARD_OPEN_EVENT` lo porta alle altre schede, che si chiudono. `head` resta fermo sopra il contenuto che scorre.
 */
export function openBottomCard(map: maplibregl.Map, content: HTMLElement, label: string, owner: unknown, onClose: () => void = () => undefined, head: HTMLElement | null = null): OpenCard {
  document.dispatchEvent(new CustomEvent(CARD_OPEN_EVENT, { detail: { owner } }));
  const close = h('button', { class: 'route-card-close', type: 'button', 'aria-label': 'Chiudi la scheda' }, ['×']);
  const grip = h('div', { class: 'route-card-grip', 'aria-hidden': 'true' });
  const card = h('aside', { class: 'route-card', 'aria-label': label }, [grip, close, head, content]);
  let open = true;
  const shut = (): void => {
    if (!open) return;
    open = false;
    card.remove();
    onClose();
  };
  close.addEventListener('click', shut);
  dragToClose(grip, card, shut);
  map.getContainer().appendChild(card);
  return { el: card, close: shut };
}

/** Registra la chiusura di una scheda quando se ne apre un'altra (di un altro `owner`). */
export function closeOnOtherCard(owner: unknown, close: () => void): void {
  document.addEventListener(CARD_OPEN_EVENT, (e) => {
    if ((e as CustomEvent<{ owner: unknown }>).detail.owner !== owner) close();
  });
}
