/**
 * `GET /link?u=<link breve>`: risolve un link breve di mappa (maps.app.goo.gl, goo.gl/maps, g.co/kgs) nel
 * link completo, che contiene le coordinate. Serve quando si condivide un luogo da Google Maps all'app:
 * il browser non può seguire il rinvio da sé (niente CORS su quei domini).
 *
 * Non è un proxy: segue i rinvii (al più MAX_HOPS) SOLO finché restano su host di link brevi ammessi e
 * restituisce in JSON l'indirizzo finale senza mai scaricarlo; nessun contenuto di terzi viene inoltrato.
 * Solo origini ammesse (come /s2/ e /dem/). Il link non viene registrato né conservato dal Worker.
 */
import { isShortLink } from '../src/lib/sharedLocation';
import { corsHeaders, type Env } from './patProxy';

export const MAX_HOPS = 5;
const TIMEOUT_MS = 6000;

export async function handleShortLink(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return json({ error: 'metodo non ammesso' }, 405);
  if (!cors['Access-Control-Allow-Origin']) return json({ error: 'origine non ammessa' }, 403);

  const start = new URL(req.url).searchParams.get('u') ?? '';
  if (start.length > 500 || !isShortLink(start)) return json({ error: 'link non ammesso' }, 400);

  let current = new URL(start);
  current.protocol = 'https:';
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let res: Response;
    try {
      res = await fetchFn(current.href, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return json({ error: 'servizio non raggiungibile' }, 502);
    }
    const location = res.headers.get('Location');
    // Il corpo non serve: si chiude subito senza leggerlo.
    await res.body?.cancel();
    if (res.status < 300 || res.status >= 400 || !location) return json({ error: `nessun rinvio (HTTP ${res.status})` }, 404);
    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      return json({ error: 'rinvio non valido' }, 502);
    }
    if (next.protocol !== 'https:' && next.protocol !== 'http:') return json({ error: 'rinvio non valido' }, 502);
    // Fuori dai link brevi: è il link completo. Non si scarica, si restituisce e basta.
    if (!isShortLink(next.href)) return json({ url: next.href }, 200);
    current = next;
  }
  return json({ error: 'troppi rinvii' }, 508);
}
