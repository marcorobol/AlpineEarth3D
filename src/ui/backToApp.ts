/** Nel sito, al ritorno da un collegamento avviato dall'app Android: riapre l'app. */
import { h } from './dom';

export function showBackToApp(url: string): void {
  const dialog = h('dialog', { class: 'confirm-dialog invite', 'aria-label': 'Torna all’app' }, [
    h('h2', {}, ['Collegamento quasi fatto']),
    h('p', {}, ['Torna nell’app Alpine Earth 3D per completarlo.']),
    h('div', { class: 'confirm-actions' }, [h('a', { class: 'sheet-btn primary', href: url }, ['Torna all’app'])]),
  ]);
  document.body.append(dialog);
  dialog.showModal();
  // Il browser può non seguire il collegamento senza un tocco: resta il tasto.
  // A pagina caricata: durante il caricamento il salto a un'altra app può bloccarlo.
  window.setTimeout(() => location.assign(url), 500);
}
