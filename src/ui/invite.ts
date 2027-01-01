/** Benvenuto alla prima visita e «Condividi con un amico»: link pulito dell'app e codice QR da inquadrare. */
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import qrcode from 'qrcode-generator';
import { APK_URL, pointToLatestApk, PUBLIC_APP_URL } from '../config/appLinks';
import { h } from './dom';

const WELCOMED = 'ae3d-welcomed';

function open(title: string, body: (Node | string)[], className: string): HTMLDialogElement {
  const dialog = h('dialog', { class: `confirm-dialog ${className}`, 'aria-label': title }, body);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const logo = (): HTMLElement => h('img', { class: 'invite-logo', src: `${import.meta.env.BASE_URL}icons/icon-192.png`, alt: '', width: 72, height: 72 });

/** Il pannello di condivisione del sistema; dove non c'è, il link si copia. Vero se è stato copiato. */
async function send(): Promise<boolean> {
  const data = { title: 'Alpine Earth 3D', text: 'La mappa 3D delle Alpi', url: PUBLIC_APP_URL };
  try {
    if (Capacitor.isNativePlatform()) await Share.share(data);
    else if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(PUBLIC_APP_URL);
      return true;
    }
  } catch {
    // Chiuso senza condividere.
  }
  return false;
}

export function showShareApp(): void {
  const qr = qrcode(0, 'M');
  qr.addData(PUBLIC_APP_URL);
  qr.make();
  const code = h('div', { class: 'invite-qr', role: 'img', 'aria-label': 'Codice QR con l’indirizzo dell’app' });
  // SVG generato dalla libreria a partire dal solo indirizzo fisso dell'app.
  code.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  const button = h('button', { type: 'button', class: 'sheet-btn primary' }, ['Invia il link']);
  button.addEventListener('click', () => void send().then((copied) => copied && (button.textContent = 'Link copiato')));
  const dialog = open('Condividi con un amico', [
    logo(),
    h('h2', {}, ['Condividi con un amico']),
    code,
    h('p', { class: 'invite-link' }, [PUBLIC_APP_URL.replace('https://', '').replace(/\/$/, '')]),
    h('div', { class: 'confirm-actions' }, [h('button', { type: 'button', class: 'sheet-btn', onclick: () => dialog.close() }, ['Chiudi']), button]),
  ], 'invite');
}

export function showWelcome(): void {
  try {
    if (localStorage.getItem(WELCOMED)) return;
    localStorage.setItem(WELCOMED, '1');
  } catch {
    return; // Senza memoria tornerebbe a ogni apertura.
  }
  const dialog = open('Benvenuto in Alpine Earth 3D', [
    logo(),
    h('h2', {}, ['Alpine Earth 3D']),
    h('p', {}, ['La mappa 3D delle Alpi: terreno, foto, meteo, neve e itinerari.']),
    h('div', { class: 'confirm-actions' }, [
      h('button', { type: 'button', class: 'sheet-btn', onclick: () => (dialog.close(), showShareApp()) }, ['Condividi con un amico']),
      h('button', { type: 'button', class: 'sheet-btn primary', autofocus: true, onclick: () => dialog.close() }, ['Entra']),
    ]),
  ], 'invite');
}

/** Il collegamento per scaricare l'app: punta al file dell'ultima versione, con il numero nel nome. */
export function apkLink(className: string): HTMLAnchorElement {
  const link = h('a', { class: className, href: APK_URL, rel: 'noopener' }, ['Scarica l’app Android (APK)']);
  pointToLatestApk(link);
  return link;
}

/** Le voci del Menu: condividere l'app e, nel browser, scaricare quella Android. */
export function inviteLinks(): HTMLElement[] {
  const share = h('button', { type: 'button', class: 'sheet-link sheet-link-btn', onclick: () => showShareApp() }, ['Condividi con un amico']);
  if (Capacitor.isNativePlatform()) return [share];
  return [
    share,
    apkLink('sheet-link'),
    h('p', { class: 'invite-note' }, ['In più: registra la traccia a schermo spento e la condivide in diretta. Chi riceve il link la segue anche dal browser.']),
  ];
}
