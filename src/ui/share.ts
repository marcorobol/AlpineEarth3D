/** Esito della condivisione: menu di sistema, link copiato, annullata dall'utente o non riuscita. */
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

type ShareNavigator = Pick<Navigator, 'share' | 'canShare'> & { clipboard?: Pick<Clipboard, 'writeText'> };

/**
 * Condivide un link: menu di condivisione del sistema dove c'è (telefoni, Safari, Edge), altrimenti copia negli appunti.
 * Il link è l'indirizzo della pagina: l'hash contiene zoom, centro, direzione e inclinazione della vista.
 */
export async function shareLink(
  data: { title: string; url: string },
  nav: ShareNavigator = navigator,
  legacy: (text: string) => boolean = legacyCopy,
  image: File | null = null,
): Promise<ShareResult> {
  // Con l'immagine il link va nel testo: diverse app, quando c'è un file, scartano il campo `url`.
  if (image && typeof nav.share === 'function' && nav.canShare?.({ files: [image] })) {
    try {
      await nav.share({ title: data.title, text: data.url, files: [image] });
      return 'shared';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (err) {
      // Chiudere il menu non è un errore; per gli altri (es. permesso negato) si prova a copiare.
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (!nav.clipboard) throw new Error('niente Clipboard API');
    await nav.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    // Permesso negato (alcune viste web integrate): il vecchio comando "copia" su un campo nascosto.
    return legacy(data.url) ? 'copied' : 'failed';
  }
}

/** Copia con `execCommand('copy')` (deprecato ma ancora supportato), per i contesti senza permesso agli appunti. */
export function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
  document.body.append(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}
