/**
 * Proposta di installare l'app, all'apertura, con un avviso come quello della nuova versione. Dove il browser ha la sua
 * richiesta (Chrome, Edge, Android) il pulsante la apre; su iPhone e iPad si può solo spiegare come fare. Non si mostra
 * nell'app già installata; chiusa, non torna per un mese.
 */
import { h } from '../ui/dom';

const KEY = 'ae3d-install-later';
export const LATER_MS = 30 * 24 * 60 * 60_000;

/** Si può riproporre? `dismissed`: quando l'avviso è stato chiuso (testo salvato, o null). */
export const canOffer = (dismissed: string | null, now: number): boolean => !(now - Number(dismissed ?? 'NaN') < LATER_MS);

/** iPhone e iPad (che da iPadOS 13 si presenta come un Mac, ma ha il tocco). */
export const isIos = (ua: string, touchPoints: number): boolean => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

/** La richiesta di installazione di Chromium (non è nei tipi standard). */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

export function offerInstall(): void {
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (installed || !canOffer(localStorage.getItem(KEY), Date.now())) return;
  let box: HTMLElement | undefined;
  const show = (text: string, install?: () => void): void => {
    box?.remove();
    const close = (): void => box?.remove();
    box = h('div', { class: 'update-banner install-banner', role: 'status' }, [
      h('span', {}, [text]),
      install ? h('button', { type: 'button', class: 'update-reload', onclick: () => { close(); install(); } }, ['Installa']) : null,
      h('button', { type: 'button', class: 'update-later', 'aria-label': 'Non ora', title: 'Non ora', onclick: () => { localStorage.setItem(KEY, String(Date.now())); close(); } }, ['×']),
    ]);
    document.body.append(box);
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    const request = e as InstallPrompt;
    show('Installa Alpine Earth 3D sul dispositivo', () => void request.prompt());
  });
  window.addEventListener('appinstalled', () => box?.remove());
  if (isIos(navigator.userAgent, navigator.maxTouchPoints)) show('Per installare l’app: Condividi, poi «Aggiungi alla schermata Home»');
}
