# Changelog

## 0.2.0 — 2026-12-06

### Aggiunto
- Deploy su GitHub Pages: workflow `.github/workflows/pages.yml` (check, build con `BASE_PATH`, `actions/deploy-pages`).
- Cloudflare Worker `worker/patProxy.ts` come proxy CORS per il WMS PAT 2015 nelle build statiche: solo GetMap di `ecw-rgb-2015`, EPSG:3857, tessere ≤ 512 px; CORS solo per le origini in `ALLOWED_ORIGINS`; cache 7 giorni. URL passato al build con `VITE_PAT_WMS_PROXY` (variabile di repo `PAT_WMS_PROXY`).
- Test del Worker (filtri, CORS, preflight) e della risoluzione dell'URL PAT.

### Verificato (2026-12-06)
- Logica del Worker eseguita in Node contro il vero WMS PAT: 200, `image/png`, CORS per l'origine ammessa.
- Build con `BASE_PATH=/AlpineEarth3D/` servita staticamente sotto `/AlpineEarth3D/` + Worker simulato su un'altra porta (cross-origin reale), Chromium headless su Canazei z16.5: 70 tessere PAT via Worker, 0 errori di rete o console.

- In produzione (2026-12-06): Worker distribuito su `alpine-earth-pat-proxy.alpine-earth.workers.dev` (200 `image/png`, CORS solo per github.io, `GetCapabilities` e altri percorsi → 400). Sito https://marcorobol.github.io/AlpineEarth3D/ aperto in Chromium headless su Canazei z16.5: 70 tessere PAT via Worker, 70 BZ, 27 Mapterhorn, 17 EOX, tutte 200, nessun errore in console.

### Corretto
- Build CI: `process` tipizzato in `vite.config.ts` senza `@types/node`.

## 0.1.1 — 2026-12-05

### Corretto
- La mappa non caricava alcuna tessera: con il pre-bundling di Vite il worker di MapLibre 6 risultava 504 ("Worker failed to load"). Ora il worker è importato come asset (`?url`) e passato a `setWorkerUrl`; funziona in dev e nella build.
- Grande area bianca opaca sulla scena: il WMS PAT 2015 restituisce bianco di "nessun dato" nelle panoramiche (vedi SOURCES.md). BZ ora è disegnato sopra TN; filtro dei quasi-bianchi connessi al bordo per le tessere TN di panoramica (z≤14), con test.

### Aggiunto
- `npm run smoke` (Playwright + Chromium headless): carica 4 viste, salva screenshot e `screenshots/report.json` (ignorata da Git). La mappa è esposta come `window.__map` solo in sviluppo.

### Misure (2026-12-05, Chromium headless con SwiftShader = rendering software, 1400×900)
| Vista | Primo caricamento completo | Quota DEM al centro | Frame/s in orbita |
|---|---|---|---|
| Sella, z12.5, pitch 65° | 7,9 s | 2518 m | 6 |
| Sassolungo, z15, pitch 70° | 5,9 s | 2366 m | 4 |
| Piz Boè area, z16, zenitale | 5,6 s | 3135 m | 12 |
| Canazei (ortofoto TN), z16.5 | 4,0 s | 1445 m | 7 |

I frame/s misurano il rendering software su CPU, **non** rappresentano una GPU reale; i tempi dipendono dalla rete e dalla cache. Nessuna risposta HTTP ≥ 400; solo richieste annullate da MapLibre durante i movimenti. Build di produzione + `vite preview` verificati (33 tessere PAT via proxy, nessun errore).

### Osservato visivamente
- Terreno e ortofoto coerenti; Sella con BZ 2023 a nord e TN 2015 a sud senza discontinuità evidenti.
- Pareti verticali (Sassolungo) con texture stirata: atteso con ortofoto 2D su DEM 2,5 m; richiede mesh fotogrammetriche (PROJECT.md).

## 0.1.0 — 2026-12-05

### Aggiunto
- MVP web locale (Vite + TypeScript + MapLibre GL JS 6) centrato su Sella/Sassolungo: terreno 3D Mapterhorn senza esagerazione, cielo/nebbia, camera orbitale (pitch fino a 85°), controllo terreno, scala.
- Layer immagini reali sovrapponibili: ortofoto Alto Adige 2023 e 2020 (WMTS), ortofoto Trentino 2015 (WMS via proxy locale), Sentinel-2 cloudless 2024 come fallback dichiarato.
- Hillshade opzionale, attribuzioni per ogni sorgente, banner con conteggio degli errori di tessera per sorgente.
- Pannello misure: zoom, quota al centro, livello DEM richiesto e passo griglia, FPS, tempo di primo caricamento.
- Catalogo sorgenti tipizzato con stato e data di verifica; SOURCES.md con esiti delle verifiche.
- Test (Vitest), lint (ESLint), typecheck.

### Decisioni
- Mapterhorn maxzoom fissato a 15 (misurato: z16+ → 404 sulla Sella).
- Ordine layer: Sentinel-2 sotto, ortofoto provinciali sopra; entrambi i servizi provinciali restituiscono trasparenza fuori copertura.
- Proxy Vite per il WMS PAT perché privo di CORS; servizio pubblico senza vincoli d'accesso dichiarati.

### Limiti
- (superato in 0.1.1) Rendering 3D non verificato visivamente in questa consegna: sulla macchina di sviluppo non c'era un browser con WebGL utilizzabile in modalità automatica. Verificati: typecheck, lint, test, risposta del server di sviluppo, proxy PAT (tessera PNG reale), tessere delle sorgenti via HTTP.
- (superato in 0.1.1) FPS e tempi di caricamento non ancora misurati.
