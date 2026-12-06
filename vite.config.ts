import { defineConfig } from 'vitest/config';
import { localDem } from './scripts/vite/localDem';
import { cesiumAssets } from './scripts/vite/cesiumAssets';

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

export default defineConfig({
  // GitHub Pages serve il sito in /<repo>/: il workflow imposta BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  plugins: [localDem(), cesiumAssets()],
  build: {
    target: 'es2022', // await di primo livello in main.ts
    rolldownOptions: { input: { main: 'index.html', cesium: 'cesium.html' } },
  },
  server: { proxy: patProxy },
  preview: { proxy: patProxy },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
