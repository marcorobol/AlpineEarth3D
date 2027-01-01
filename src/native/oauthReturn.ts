/**
 * Collegamento di Intervals.icu e Strava dall'app Android. L'accesso avviene nel browser del telefono, che torna al
 * sito pubblico (l'unico indirizzo di ritorno registrato); il sito riapre l'app con lo schema qui sotto, e l'app finisce
 * lo scambio con la verifica che ha tenuto per sé. Il codice da solo non serve a chi non ha la verifica (PKCE) o il
 * secret (Worker).
 */
export const APP_SCHEME = 'org.alpineearth3d.app';
/** In coda allo `state`: il ritorno è per l'app. */
export const APP_MARK = '-app';

/** Nel sito: l'indirizzo è un ritorno destinato all'app? */
export function isAppReturn(search: string): boolean {
  const q = new URLSearchParams(search);
  return Boolean(q.get('state')?.endsWith(APP_MARK)) && (q.has('code') || q.has('error'));
}

/** Il collegamento che riapre l'app con gli stessi parametri. */
export const appReturnUrl = (search: string): string => `${APP_SCHEME}://oauth${search}`;

/** Nell'app: i parametri di un ritorno arrivato dal sito, o null se il link è un altro. */
export function returnSearch(url: string): string | null {
  const prefix = `${APP_SCHEME}://oauth`;
  if (!url.startsWith(prefix)) return null;
  const search = url.slice(prefix.length).replace(/^\//, '');
  return isAppReturn(search) ? search : null;
}
