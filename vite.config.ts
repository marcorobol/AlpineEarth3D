import { defineConfig } from 'vitest/config';
import type { ProxyOptions } from 'vite';
import { localDem } from './scripts/vite/localDem';
import { cesiumAssets } from './scripts/vite/cesiumAssets';
import { webAnalytics } from './scripts/vite/webAnalytics';
import { serviceWorker } from './scripts/vite/serviceWorker';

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
};

/**
 * Facoltativo, solo sviluppo: `/cf-worker/...` → Cloudflare Worker (WORKER_DEV_TARGET, es. l'anteprima
 * `wrangler dev --remote` su http://127.0.0.1:8787 o il Worker distribuito). Con
 * VITE_PAT_WMS_PROXY=/cf-worker il browser parla solo con il server di sviluppo: funziona anche
 * aprendo l'app da un'altra macchina o tramite inoltro di porta. Le richieste same-origin non
 * hanno Origin: il proxy ne imposta uno ammesso dal Worker.
 */
const workerDevTarget = process.env.WORKER_DEV_TARGET;
const workerProxy: Record<string, ProxyOptions> = workerDevTarget
  ? {
      '/cf-worker': {
        target: workerDevTarget,
        changeOrigin: true,
        headers: { Origin: 'http://localhost:5173' },
        rewrite: (p: string) => p.replace(/^\/cf-worker/, ''),
      },
    }
  : {};

export default defineConfig({
  // GitHub Pages serve il sito in /<repo>/: il workflow imposta BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  // I test non leggono .env.local (chiavi e indirizzi locali): stessi risultati in locale e in CI.
  envDir: process.env.VITEST ? 'tests/fixtures' : '.',
  plugins: [localDem(), cesiumAssets(), webAnalytics(), serviceWorker()],
  build: {
    target: 'es2022', // await di primo livello in main.ts
    rolldownOptions: { input: { main: 'index.html', cesium: 'cesium.html', privacy: 'privacy.html' } },
  },
  server: { proxy: { ...patProxy, ...workerProxy } },
  preview: { proxy: patProxy },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
