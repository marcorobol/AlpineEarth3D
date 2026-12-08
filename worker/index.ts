/**
 * Router del Worker: /s2/... → Sentinel-2 datato (CDSE), /dem/... → archivi PMTiles (R2), /link → link brevi di
 * mappe condivise risolti nel link completo, il resto → proxy WMS PAT.
 */
import { handleDem, type Env as DemEnv } from './dem';
import { handle as handlePat } from './patProxy';
import { handleS2, type Env as S2Env } from './s2';
import { handleShortLink } from './shortLink';

type Env = S2Env & DemEnv;

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/s2/')) return handleS2(req, env);
    if (path.startsWith('/dem/')) return handleDem(req, env);
    if (path === '/link') return handleShortLink(req, env);
    return handlePat(req, env);
  },
};
