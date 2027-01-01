/**
 * Avviso di nuova versione. La build pubblica `version.json`: la pagina aperta lo rilegge all'avvio, quando torna in
 * primo piano e ogni mezz'ora; se il commit è cambiato fa scaricare la nuova versione al service worker e poi avvisa.
 */
import { APK_URL, RELEASES_API } from '../config/appLinks';
import { h } from '../ui/dom';
import { compareVersions } from '../ui/whatsNew';

export interface BuildInfo {
  version: string;
  commit: string;
}

export const isNewBuild = (current: string, remote: Partial<BuildInfo> | null): boolean => Boolean(remote?.commit && remote.commit !== current);

const EVERY_MS = 30 * 60_000;

/** Aspetta che il service worker abbia scaricato e attivato la nuova versione (al più un minuto). */
async function download(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  await reg.update();
  const worker = reg.installing ?? reg.waiting;
  if (!worker) return;
  await new Promise<void>((done) => {
    const t = setTimeout(done, 60_000);
    worker.addEventListener('statechange', () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;
      clearTimeout(t);
      done();
    });
  });
}

export function watchUpdates(commit: string, base: string): void {
  let told = false;
  let busy = false;
  const check = async (): Promise<void> => {
    if (told || busy || document.hidden) return;
    busy = true;
    try {
      const res = await fetch(`${base}version.json`, { cache: 'no-store' });
      const remote = res.ok ? ((await res.json()) as BuildInfo) : null;
      if (!isNewBuild(commit, remote)) return;
      // Se il download non riesce si avvisa lo stesso: ricaricando con la rete arriva comunque.
      await download().catch(() => undefined);
      told = true;
      banner(remote!.version);
    } catch {
      // Senza rete: si riprova più tardi.
    } finally {
      busy = false;
    }
  };
  setTimeout(() => void check(), 5000);
  setInterval(() => void check(), EVERY_MS);
  document.addEventListener('visibilitychange', () => void check());
}

function banner(version: string): void {
  const box = h('div', { class: 'update-banner', role: 'status' }, [
    h('span', {}, [`Nuova versione ${version} disponibile`]),
    h('button', { type: 'button', class: 'update-reload', onclick: () => location.reload() }, ['Ricarica']),
    h('button', { type: 'button', class: 'update-later', 'aria-label': 'Più tardi', onclick: () => box.remove() }, ['×']),
  ]);
  document.body.append(box);
}

/**
 * L'app Android non si aggiorna da sola: se su GitHub c'è un APK più recente lo dice, con il collegamento per
 * scaricarlo (si apre nel browser; si installa sopra, senza perdere i dati).
 */
export function watchApkUpdates(current: string): void {
  let told = false;
  const check = async (): Promise<void> => {
    if (told || document.hidden) return;
    try {
      const res = await fetch(RELEASES_API, { signal: AbortSignal.timeout(15_000) });
      const version = res.ok ? ((await res.json()) as { tag_name?: string }).tag_name?.replace(/^v/, '') : undefined;
      if (!version || compareVersions(version, current) <= 0) return;
      told = true;
      const box = h('div', { class: 'update-banner', role: 'status' }, [
        h('span', {}, [`Nuova versione ${version} dell’app`]),
        h('a', { class: 'update-now', href: APK_URL }, ['Scarica']),
        h('button', { type: 'button', class: 'update-later', 'aria-label': 'Non ora', onclick: () => box.remove() }, ['×']),
      ]);
      document.body.append(box);
    } catch {
      // Senza rete: alla prossima apertura.
    }
  };
  setTimeout(() => void check(), 5000);
  document.addEventListener('visibilitychange', () => void check());
}
