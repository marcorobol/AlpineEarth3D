/**
 * Router del Worker: /s2/... → Sentinel-2 datato (CDSE), /snow/... → neve e neve bagnata (CDSE), /dem/... → archivi PMTiles (R2), /link → link brevi di
 * mappe condivise risolti nel link completo, /strava/... → token Strava, /c2c/... → uscite
 * con traccia degli itinerari Camptocamp, /stations → stazioni meteo di valanghe.report, /tn-snow → neve delle stazioni di Meteotrentino, /fvg/wms → ortofoto Friuli Venezia Giulia, il resto → proxy WMS PAT.
 */
import { handleC2c } from './c2c';
import { handleDem, type Env as DemEnv } from './dem';
import { handleField } from './field';
import { handleFvg } from './fvgProxy';
import { handleLive, LiveTracks, type Env as LiveEnv } from './live';
import { handle as handlePat } from './patProxy';
import { handleS2, type Env as S2Env } from './s2';
import { handleShortLink } from './shortLink';
import { handleSnow } from './snow';
import { handleStations } from './stations';
import { handleTnSnow } from './tnSnow';
import { handleStrava, type Env as StravaEnv } from './strava';

type Env = S2Env & DemEnv & StravaEnv & LiveEnv;

// Cloudflare cerca la classe del Durable Object tra le esportazioni del Worker.
export { LiveTracks };

export default {
  fetch(req: Request, env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/s2/')) return handleS2(req, env);
    if (path.startsWith('/snow/')) return handleSnow(req, env);
    if (path.startsWith('/field/')) return handleField(req, env, ctx!);
    if (path.startsWith('/dem/')) return handleDem(req, env);
    if (path === '/link') return handleShortLink(req, env);
    if (path.startsWith('/strava/')) return handleStrava(req, env);
    if (path.startsWith('/fvg/')) return handleFvg(req, env);
    if (path.startsWith('/c2c/')) return handleC2c(req, env);
    if (path === '/stations') return handleStations(req, env);
    if (path === '/tn-snow') return handleTnSnow(req, env);
    if (path.startsWith('/live/') || path.startsWith('/l/') || path === '/.well-known/assetlinks.json') return handleLive(req, env);
    return handlePat(req, env);
  },
};
