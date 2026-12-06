/** Router del Worker: /s2/... → Sentinel-2 datato (CDSE), il resto → proxy WMS PAT. */
import { handle as handlePat } from './patProxy';
import { handleS2, type Env } from './s2';

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return new URL(req.url).pathname.startsWith('/s2/') ? handleS2(req, env) : handlePat(req, env);
  },
};
