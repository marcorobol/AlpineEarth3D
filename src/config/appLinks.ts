/** Indirizzi pubblici dell'app, per i link da condividere (nell'app Android l'origine è locale). */
export const PUBLIC_APP_URL = 'https://marcorobol.github.io/AlpineEarth3D/';
/** L'ultima versione pubblicata dell'app Android. */
export const RELEASES_API = 'https://api.github.com/repos/marcorobol/AlpineEarth3D/releases/latest';
export const APK_URL = 'https://github.com/marcorobol/AlpineEarth3D/releases/latest/download/alpine-earth-3d.apk';

/** L'identificativo di una diretta da un link condiviso (`segui.…/<codice>`, `…/l/<codice>` o `?live=<codice>`). */
export function liveIdFrom(url: string): string | null {
  return /(?:\/\/segui\.[^/]+\/|\/l\/|[?&]live=)([0-9a-f]{32}|[A-Za-z0-9]{12})(?![A-Za-z0-9])/.exec(url)?.[1] ?? null;
}
