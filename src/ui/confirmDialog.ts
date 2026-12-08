import { h } from './dom';

/**
 * Finestra modale di conferma (elemento <dialog> nativo: Esc e il pulsante Annulla chiudono con "no").
 * Si risolve con true solo se si preme il pulsante di conferma.
 */
export function confirmDialog(o: { title: string; body: string[]; confirm: string; cancel?: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const ok = h('button', { type: 'submit', class: 'sheet-btn primary', value: 'ok' }, [o.confirm]);
    const no = h('button', { type: 'submit', class: 'sheet-btn', value: 'no' }, [o.cancel ?? 'Annulla']);
    const dialog = h('dialog', { class: 'confirm-dialog', 'aria-labelledby': 'confirm-title' }, [
      h('form', { method: 'dialog' }, [
        h('h2', { id: 'confirm-title' }, [o.title]),
        ...o.body.map((p) => h('p', {}, [p])),
        h('div', { class: 'confirm-actions' }, [no, ok]),
      ]),
    ]);
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok');
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    no.focus();
  });
}
