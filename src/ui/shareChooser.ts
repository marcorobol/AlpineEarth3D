/** «Condividi» della colonna: la vista che si sta guardando, la posizione in diretta o l'app. */
import { APK_URL } from '../config/appLinks';
import { h, svg } from './dom';
import { ICON } from './icons';
import { showShareApp } from './invite';

export interface ShareChoices {
  view(): void;
  /** Solo dove si può registrare (app Android). */
  live?: () => void;
}

export function showShareChooser(o: ShareChoices): void {
  const dialog: HTMLDialogElement = h('dialog', { class: 'confirm-dialog share-chooser', 'aria-label': 'Condividi' });
  const choice = (icon: string, title: string, detail: string, run?: () => void): HTMLElement => {
    const button = h('button', { type: 'button', class: 'share-choice' }, [svg(icon), h('span', {}, [h('strong', {}, [title]), h('small', {}, [detail])])]);
    if (run)
      button.addEventListener('click', () => {
        dialog.close();
        run();
      });
    else button.disabled = true;
    return button;
  };
  dialog.append(
    h('h2', {}, ['Condividi']),
    choice(ICON.share, 'Questa vista', 'Il link alla mappa come la stai guardando', o.view),
    choice(ICON.locate, 'La mia posizione in diretta', o.live ? 'Registra la traccia e la fa seguire con un link' : 'Solo con l’app Android', o.live),
    ...(o.live ? [] : [h('a', { class: 'share-apk', href: APK_URL, rel: 'noopener' }, ['Scarica l’app Android (APK)'])]),
    choice(ICON.app, 'Alpine Earth 3D', 'Il link dell’app e il codice QR', showShareApp),
    h('div', { class: 'confirm-actions' }, [h('button', { type: 'button', class: 'sheet-btn', onclick: () => dialog.close() }, ['Annulla'])]),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
