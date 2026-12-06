# Alpine Earth 3D

Visualizzatore 3D personale delle montagne del Trentino-Alto Adige (prototipo Sella/Sassolungo). Uso personale, dati aperti. Obiettivi e roadmap in [PROJECT.md](PROJECT.md); fonti verificate in [SOURCES.md](SOURCES.md).

## Avvio locale

Requisiti: Node.js ≥ 20 (testato con 24), browser con WebGL2.

```bash
npm install
```

```bash
npm run dev
```

Apri http://localhost:5173/ (o http://127.0.0.1:5173/). La posizione della camera è salvata nell'URL (`#zoom/lat/lon/bearing/pitch`).

L'ortofoto del Trentino passa da un proxy perché il WMS provinciale non invia CORS: in locale è il proxy del server Vite (`npm run dev`, `npm run preview`); nelle build statiche è un Cloudflare Worker (vedi sotto).

## Deploy su GitHub Pages

Il workflow `.github/workflows/pages.yml` a ogni push su `main` esegue `npm run check`, compila con `BASE_PATH=/<repo>/` e pubblica `dist/`.

1. **Worker per l'ortofoto Trentino** (una volta; piano gratuito Cloudflare Workers, serve un account):
   ```bash
   npx wrangler login
   npx wrangler deploy --config worker/wrangler.toml
   ```
   Restituisce un URL tipo `https://alpine-earth-pat-proxy.<account>.workers.dev`. Le origini ammesse sono in `worker/wrangler.toml` (`ALLOWED_ORIGINS`).
   Il Worker (`worker/patProxy.ts`) inoltra solo GetMap del layer `ecw-rgb-2015` in EPSG:3857 con tessere ≤ 512 px e mette in cache le risposte per 7 giorni sul bordo Cloudflare.
2. **GitHub** → Settings → Secrets and variables → Actions: `PAT_WMS_PROXY` = URL del Worker stampato da wrangler, es. `https://alpine-earth-pat-proxy.<sottodominio>.workers.dev` (non il solo sottodominio; come *Variable* o *Secret*; l'URL non è riservato, finisce nel JS pubblico).
3. **GitHub** → Settings → Pages → Source: *GitHub Actions*.

Senza `PAT_WMS_PROXY` il sito funziona, ma il layer Trentino 2015 dà errori di tessera (resta Sentinel-2 sotto). Build locale equivalente: `BASE_PATH=/AlpineEarth3D/ VITE_PAT_WMS_PROXY=<url> npm run build`.

## Controlli qualità

```bash
npm run check
```

Esegue `tsc --noEmit`, ESLint e Vitest. Singolarmente: `npm run typecheck`, `npm run lint`, `npm test`. Build: `npm run build`.

## Verifica visiva automatica

Con il server di sviluppo avviato:

```bash
npm run smoke
```

Usa Playwright con Chromium headless (rendering software SwiftShader): apre 4 viste della Sella, salva screenshot e `report.json` in `screenshots/` (ignorata da Git). Prima volta: `npx playwright install chromium` (~125 MB di download). I frame/s misurati così non rappresentano una GPU reale.

## Struttura

- `src/config/sources.ts` — catalogo sorgenti (URL, licenza, attribuzione, risoluzione dichiarata, stato e data di verifica).
- `src/map/style.ts` — costruzione dello stile MapLibre (terreno senza esagerazione, ordine layer, hillshade).
- `src/lib/geo.ts` — funzioni pure (tessere, passo griglia, Terrarium).
- `src/lib/nodataMask.ts`, `src/map/patProtocol.ts` — rimozione del bianco di "nessun dato" dalle panoramiche del WMS PAT.
- `src/lib/patUrl.ts` — scelta del proxy PAT (Vite oppure Worker da `VITE_PAT_WMS_PROXY`).
- `worker/` — Cloudflare Worker proxy CORS per il WMS PAT (`wrangler.toml`, `patProxy.ts`).
- `src/ui/panel.ts` — pannello: selettore sorgenti, hillshade, misure, errori di caricamento.
- `tests/` — test unitari.

## Cosa mostra il pannello "Misure"
Zoom/pitch, quota del DEM renderizzato al centro, livello di tessera DEM richiesto e relativo passo di griglia, frame al secondo durante il rendering, tempo al primo caricamento completo. Il passo di griglia **non** è la risoluzione effettiva: Mapterhorn usa dati a 5 m (TN) e 2,5 m (BZ), vedi SOURCES.md.

## Limiti noti
- Nessun dato scaricato in locale; tutto in streaming da servizi pubblici.
- Ortofoto Trentino ferma al 2015; Veneto senza ortofoto (resta Sentinel-2 10 m).
- Nessuna immagine invernale/stagionale datata ancora.
- Ortofoto TN alle basse risoluzioni: nevai/ghiacciai estesi che toccano il bordo della tessera possono mostrare il layer sottostante (effetto del filtro "nessun dato").
- Pareti verticali con texture stirata (ortofoto 2D su DEM).
