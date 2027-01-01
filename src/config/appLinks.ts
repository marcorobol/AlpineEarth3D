/** Indirizzi pubblici dell'app, per i link da condividere (nell'app Android l'origine è locale). */
export const PUBLIC_APP_URL = 'https://marcorobol.github.io/AlpineEarth3D/';
export const APK_URL = 'https://github.com/marcorobol/AlpineEarth3D/releases/latest/download/alpine-earth-3d.apk';

/** L'identificativo di una diretta da un link condiviso (`…/l/<id>` del Worker o `?live=<id>`). */
export function liveIdFrom(url: string): string | null {
  return /(?:\/l\/|[?&]live=)([0-9a-f]{32})(?![0-9a-f])/.exec(url)?.[1] ?? null;
}
