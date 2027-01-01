/**
 * Worker «segui»: solo i link corti della diretta (`segui.…workers.dev/<codice>`) e la dichiarazione che Android li
 * apra nell'app. Nessun dato: le tracce stanno nel Worker principale (worker/live.ts).
 */
import { assetLinks, CODE, linkPage } from './live';

export default {
  fetch(req: Request, env: { APP_URL: string; APP_CERT_SHA256: string }): Response {
    const path = new URL(req.url).pathname;
    if (path === '/.well-known/assetlinks.json') return assetLinks(env.APP_CERT_SHA256);
    const code = new RegExp(`^/(${CODE})$`).exec(path)?.[1];
    return code ? linkPage(code, env.APP_URL) : Response.redirect(env.APP_URL, 302);
  },
};
