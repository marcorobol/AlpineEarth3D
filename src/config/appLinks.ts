/** Indirizzi pubblici dell'app, per i link da condividere (nell'app Android l'origine è locale). */
export const PUBLIC_APP_URL = 'https://marcorobol.github.io/AlpineEarth3D/';
/** L'ultima versione pubblicata dell'app Android. */
export const RELEASES_API = 'https://api.github.com/repos/marcorobol/AlpineEarth3D/releases/latest';
/** Nome fisso, di riserva: si usa se non si riesce a sapere qual è l'ultima versione. */
export const APK_URL = 'https://github.com/marcorobol/AlpineEarth3D/releases/latest/download/alpine-earth-3d.apk';

export interface Apk {
  version: string;
  /** Il file con la versione nel nome, se la release ce l'ha. */
  url: string;
}

/** L'APK dell'ultima release di GitHub (risposta di RELEASES_API); null se non si capisce. */
export function apkFrom(release: { tag_name?: string; assets?: { name?: string; browser_download_url?: string }[] }): Apk | null {
  const version = release.tag_name?.replace(/^v/, '');
  if (!version) return null;
  const named = release.assets?.find((a) => a.name === `alpine-earth-3d-${version}.apk`);
  return { version, url: named?.browser_download_url ?? APK_URL };
}

export async function latestApk(): Promise<Apk | null> {
  try {
    const res = await fetch(RELEASES_API, { signal: AbortSignal.timeout(15_000) });
    return res.ok ? apkFrom(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Fa puntare un collegamento all'APK con la versione nel nome, appena si sa qual è. */
export function pointToLatestApk(link: HTMLAnchorElement): void {
  void latestApk().then((apk) => apk && (link.href = apk.url));
}

/** L'identificativo di una diretta da un link condiviso (`segui.…/<codice>`, `…/l/<codice>` o `?live=<codice>`). */
export function liveIdFrom(url: string): string | null {
  return /(?:\/\/segui\.[^/]+\/|\/l\/|[?&]live=)([0-9a-f]{32}|[A-Za-z0-9]{12})(?![A-Za-z0-9])/.exec(url)?.[1] ?? null;
}
