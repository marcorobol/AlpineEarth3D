/** Finestra «Novità»: le versioni uscite dall'ultima aperta in questo browser. */
import { RELEASE_NOTES, type ReleaseNote } from '../releaseNotes';
import { h } from './dom';

const SEEN_KEY = 'ae3d-seen-version';

export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/**
 * Note da mostrare aprendo `current` dopo `seen`. Senza `seen`: a chi usava già l'app (`returning`) tutte quelle
 * scritte, a chi arriva per la prima volta nessuna.
 */
export function notesSince(notes: ReleaseNote[], current: string, seen: string | null, returning: boolean): ReleaseNote[] {
  if (!seen && !returning) return [];
  return notes.filter((n) => compareVersions(n.version, current) <= 0 && (!seen || compareVersions(n.version, seen) > 0));
}

function show(notes: ReleaseNote[], repo: string): void {
  const dialog = h('dialog', { class: 'confirm-dialog whats-new', 'aria-labelledby': 'whats-new-title' }, [
    h('form', { method: 'dialog' }, [
      h('h2', { id: 'whats-new-title' }, ['Novità']),
      h('div', { class: 'whats-new-list' }, notes.flatMap((n) => [h('h3', {}, [`Versione ${n.version}`]), h('ul', {}, n.items.map((t) => h('li', {}, [t])))])),
      h('div', { class: 'confirm-actions' }, [
        repo ? h('a', { class: 'whats-new-all', href: `${repo}/blob/main/CHANGELOG.md`, target: '_blank', rel: 'noopener' }, ['Tutte le modifiche']) : null,
        h('button', { type: 'submit', class: 'sheet-btn primary', autofocus: true }, ['Ho capito']),
      ]),
    ]),
  ]);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** All'avvio: mostra le novità non ancora viste e ricorda la versione. */
export function announceRelease(current: string, returning: boolean, repo: string): void {
  let seen: string | null;
  try {
    seen = localStorage.getItem(SEEN_KEY);
    localStorage.setItem(SEEN_KEY, current);
  } catch {
    return; // Senza memoria la finestra tornerebbe a ogni apertura.
  }
  const notes = notesSince(RELEASE_NOTES, current, seen, returning);
  if (notes.length) show(notes, repo);
}

/** Dal menu: le novità delle versioni recenti. */
export function showReleaseNotes(current: string, repo: string): void {
  show(notesSince(RELEASE_NOTES, current, null, true), repo);
}
