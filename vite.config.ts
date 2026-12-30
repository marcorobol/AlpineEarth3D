import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { loadEnv, type ProxyOptions } from 'vite';
import { localDem } from './scripts/vite/localDem';
import { cesiumAssets } from './scripts/vite/cesiumAssets';
import { webAnalytics } from './scripts/vite/webAnalytics';
import { serviceWorker } from './scripts/vite/serviceWorker';
import { geotiffStubs, licenses } from './scripts/vite/licenses';

/**
 * Proxy locale per il WMS ortofoto PAT 2015: il servizio è pubblico e gratuito
 * (AccessConstraints/Fees: NONE nei GetCapabilities, licenza CC BY 2.5 IT) ma non
 * invia intestazioni CORS, che WebGL richiede per usare le immagini come texture.
 * Il proxy inoltra solo richieste a quel percorso; non aggiunge credenziali e
 * funziona solo con `npm run dev` / `npm run preview`. Per le build statiche (GitHub Pages)
 * si usa il Cloudflare Worker in worker/ tramite VITE_PAT_WMS_PROXY. Vedi SOURCES.md.
 */
const patProxy = {
  '/proxy/pat-wms': {
    target: 'https://siat.provincia.tn.it',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/proxy\/pat-wms/, '/geoserver/stem'),
  },
  // WMS ortofoto Friuli Venezia Giulia (IRDAT), anch'esso senza CORS.
  '/proxy/fvg/wms': {
    target: 'https://irdat-ortofoto.regione.fvg.it',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/proxy\/fvg\/wms/, '/geoserver/ortofoto/ows'),
  },
};

/**
 * Facoltativo, solo sviluppo: `/cf-worker/...` → Cloudflare Worker (WORKER_DEV_TARGET, es. l'anteprima
 * `wrangler dev --remote` su http://127.0.0.1:8787 o il Worker distribuito). Con
 * VITE_PAT_WMS_PROXY=/cf-worker il browser parla solo con il server di sviluppo: funziona anche
 * aprendo l'app da un'altra macchina o tramite inoltro di porta. Le richieste same-origin non
 * hanno Origin: il proxy ne imposta uno ammesso dal Worker.
 * Letto dalla shell o da `.env.local` (2026-12-11): con VITE_PAT_WMS_PROXY=/cf-worker nel file e WORKER_DEV_TARGET
 * solo lì, prima `/cf-worker` non era inoltrato e le tessere PAT tornavano la pagina HTML (Trentino 2015 vuoto).
 */
const workerDevTarget = process.env.WORKER_DEV_TARGET ?? (process.env.VITEST ? undefined : loadEnv('development', process.cwd(), 'WORKER_').WORKER_DEV_TARGET);
/**
 * `wrangler dev --remote` (4.x) rifiuta con "Disallowed remote preview request" le richieste con Host 127.0.0.1 o con
 * un'origine diversa dalla sua (verificato 2026-12-11, wrangler 4.172.1): con un Worker locale si chiama localhost e
 * si dichiara l'origine del Worker stesso (ammessa in worker/wrangler.toml). Con il Worker distribuito, l'origine di Vite.
 */
function workerTarget(target: string): { target: string; origin: string } {
  const u = new URL(target);
  if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return { target, origin: 'http://localhost:5173' };
  u.hostname = 'localhost';
  return { target: u.origin, origin: u.origin };
}
const worker = workerDevTarget ? workerTarget(workerDevTarget) : null;
/** Ortofoto Friuli in sviluppo: direttamente a IRDAT, così funziona anche prima di ridistribuire il Worker (va per primo: vince sul prefisso /cf-worker). */
const fvgDevProxy: Record<string, ProxyOptions> = {
  '/cf-worker/fvg/wms': {
    target: 'https://irdat-ortofoto.regione.fvg.it',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/cf-worker\/fvg\/wms/, '/geoserver/ortofoto/ows'),
  },
};
/** Stazioni meteo in sviluppo: direttamente alla fonte, così funzionano anche prima di ridistribuire il Worker. */
const stationsDevProxy: Record<string, ProxyOptions> = {
  '/cf-worker/stations': {
    target: 'https://valanghe.report',
    changeOrigin: true,
    rewrite: () => '/eaws_weather_stations/linea.geojson',
  },
};
const workerProxy: Record<string, ProxyOptions> = worker
  ? {
      ...fvgDevProxy,
      ...stationsDevProxy,
      '/cf-worker': {
        target: worker.target,
        changeOrigin: true,
        headers: { Origin: worker.origin },
        rewrite: (p: string) => p.replace(/^\/cf-worker/, ''),
      },
    }
  : {
      ...fvgDevProxy,
      ...stationsDevProxy,
      // Ripiego senza WORKER_DEV_TARGET (es. vuota in .env.local con VITE_PAT_WMS_PROXY=/cf-worker): il WMS PAT va
      // direttamente alla Provincia, come /proxy/pat-wms. Le altre funzioni del Worker (Sentinel-2 live, DEM, Strava)
      // restano senza destinazione e rispondono con la pagina dell'app.
      '/cf-worker/ecw-rgb-2015/wms': {
        target: 'https://siat.provincia.tn.it',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/cf-worker/, '/geoserver/stem'),
      },
    };

/** Commit della build (breve), con «+» se ci sono modifiche non salvate; in CI da GITHUB_SHA se manca git. */
function buildCommit(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain --untracked-files=no', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
    return dirty ? `${sha}+` : sha;
  } catch {
    return process.env.GITHUB_SHA?.slice(0, 7) ?? 'sconosciuto';
  }
}

/** Indirizzo GitHub del repository (da GITHUB_REPOSITORY in CI, altrimenti dal remote `origin`), o vuoto. */
function repoUrl(): string {
  if (process.env.GITHUB_REPOSITORY) return `https://github.com/${process.env.GITHUB_REPOSITORY}`;
  try {
    const remote = execSync('git remote get-url origin', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(remote);
    return m ? `https://github.com/${m[1]}` : '';
  } catch {
    return '';
  }
}

const BUILD = { version: (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version, commit: buildCommit() };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(BUILD.version),
    __APP_COMMIT__: JSON.stringify(BUILD.commit),
    __APP_REPO__: JSON.stringify(repoUrl()),
  },
  // GitHub Pages serve il sito in /<repo>/: il workflow imposta BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  // I test non leggono .env.local (chiavi e indirizzi locali): stessi risultati in locale e in CI.
  envDir: process.env.VITEST ? 'tests/fixtures' : '.',
  plugins: [geotiffStubs(), localDem(), cesiumAssets(), webAnalytics(), licenses(repoUrl()), serviceWorker(BUILD)],
  worker: { format: 'es', plugins: () => [geotiffStubs()] },
  build: {
    target: 'es2022', // await di primo livello in main.ts
    rolldownOptions: { input: { main: 'index.html', cesium: 'cesium.html', privacy: 'privacy.html' } },
  },
  server: { proxy: { ...patProxy, ...workerProxy } },
  preview: { proxy: patProxy },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
