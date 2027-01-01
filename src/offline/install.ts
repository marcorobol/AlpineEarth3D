/**
 * Proposta di installare l'app, all'apertura, con un avviso come quello della nuova versione. Dove il browser ha la sua
 * richiesta (Chrome, Edge, Android) il pulsante la apre; su iPhone e iPad si può solo spiegare come fare. Non si mostra
 * nell'app già installata; chiusa, torna alla prossima apertura (richiesta dell'utente, 2026-12-30).
 */
import { Capacitor } from '@capacitor/core';
import { h } from '../ui/dom';

/** iPhone e iPad (che da iPadOS 13 si presenta come un Mac, ma ha il tocco). */
export const isIos = (ua: string, touchPoints: number): boolean => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

/** La richiesta di installazione di Chromium (non è nei tipi standard). */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

const isInstalled = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const IOS_HOW = 'Per installare l’app: Condividi, poi «Aggiungi alla schermata Home»';
/** L'ultima richiesta di installazione offerta dal browser, non ancora usata. */
let pending: InstallPrompt | null = null;

/** Tasto «Installa l'app» per il menu; nascosto nell'app già installata. Senza la richiesta del browser spiega come fare. */
export function installButton(): HTMLElement {
  const note = h('p', { class: 'offline-text', hidden: true });
  const button = h('button', { type: 'button', class: 'sheet-btn' }, ['Installa l’app']);
  button.addEventListener('click', () => {
    if (pending) {
      void pending.prompt();
      pending = null;
      return;
    }
    note.hidden = false;
    note.textContent = isIos(navigator.userAgent, navigator.maxTouchPoints)
      ? `${IOS_HOW}.`
      : 'Dal menu del browser scegli «Installa app» o «Aggiungi alla schermata Home». Se la voce manca, l’app è già installata o questo browser non lo permette.';
  });
  const box = h('div', { class: 'install-row', hidden: isInstalled() || Capacitor.isNativePlatform() }, [button, note]);
  window.addEventListener('appinstalled', () => (box.hidden = true));
  return box;
}

export function offerInstall(): void {
  if (isInstalled()) return;
  let box: HTMLElement | undefined;
  const show = (text: string, install?: () => void): void => {
    box?.remove();
    const close = (): void => box?.remove();
    box = h('div', { class: 'update-banner install-banner', role: 'status' }, [
      h('span', {}, [text]),
      install ? h('button', { type: 'button', class: 'update-reload', onclick: () => { close(); install(); } }, ['Installa']) : null,
      h('button', { type: 'button', class: 'update-later', 'aria-label': 'Non ora', title: 'Non ora', onclick: close }, ['×']),
    ]);
    document.body.append(box);
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pending = e as InstallPrompt;
    // La stessa richiesta serve all'avviso e al tasto del menu: si può aprire una volta sola.
    show('Installa Alpine Earth 3D sul dispositivo', () => {
      void pending?.prompt();
      pending = null;
    });
  });
  window.addEventListener('appinstalled', () => box?.remove());
  if (isIos(navigator.userAgent, navigator.maxTouchPoints)) show(IOS_HOW);
}
