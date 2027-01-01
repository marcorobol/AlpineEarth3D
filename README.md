# Alpine Earth 3D

Visualizzatore 3D personale delle montagne del Trentino-Alto Adige (prototipo Sella/Sassolungo). Uso personale, dati aperti. Obiettivi e roadmap in [PROJECT.md](PROJECT.md); fonti verificate in [SOURCES.md](SOURCES.md).

## Avvio locale

Requisiti: Node.js ≥ 20 (testato con 24), browser con WebGL2.

```bash
npm install
cp .env.example .env.local   # facoltativo: variabili commentate, tutte con un ripiego se vuote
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
   **Deploy automatico del Worker** (`.github/workflows/worker.yml`): a ogni push su `main` che tocca `worker/**` esegue typecheck, lint e test del Worker, poi `wrangler deploy`. Richiede due *secret* di repo:
   - `CLOUDFLARE_API_TOKEN`: dashboard Cloudflare → My Profile → API Tokens → Create Token → modello *Edit Cloudflare Workers*, limitato al proprio account;
   - `CLOUDFLARE_ACCOUNT_ID`: ID dell'account (dashboard → Workers & Pages, colonna destra).
   Avvio manuale: Actions → *Deploy Cloudflare Worker (proxy PAT)* → Run workflow.
   **Sentinel-2 del giorno** (percorso `/s2/` del Worker, `worker/s2.ts`): serve un client OAuth del Copernicus Data Space Ecosystem, *non* di tipo SPA (https://shapps.dataspace.copernicus.eu/dashboard/#/account/settings → OAuth clients), salvato solo come secret del Worker:
   ```bash
   cd worker && npx wrangler secret put CDSE_CLIENT_ID && npx wrangler secret put CDSE_CLIENT_SECRET
   ```
   Senza secret il percorso risponde 503 e l'app mostra il mosaico 2024. Prova in locale senza file di credenziali: in `worker/` `npx wrangler dev --remote` (codice locale, secret del Worker distribuito), poi
   ```bash
   WORKER_DEV_TARGET=http://127.0.0.1:8787 VITE_PAT_WMS_PROXY=/cf-worker npm run dev
   ```
   Il server di sviluppo inoltra `/cf-worker/...` al Worker: il browser non deve raggiungere la porta 8787 (utile con inoltro di porta). Per usare il Worker distribuito: `WORKER_DEV_TARGET=https://alpine-earth-pat-proxy.alpine-earth.workers.dev`.
   **Strava (facoltativo, percorso `/strava/` del Worker, `worker/strava.ts`)**: per vedere le proprie attività serve un'applicazione API Strava personale. Su https://www.strava.com/settings/api si crea l'app (nome senza la parola "Strava", sito `https://marcorobol.github.io/AlpineEarth3D/`, *Authorization Callback Domain* `marcorobol.github.io`; `localhost` e `127.0.0.1` sono sempre ammessi per lo sviluppo), poi si salvano "Client ID" e "Client Secret" solo come secret del Worker:
   ```bash
   npx wrangler secret put STRAVA_CLIENT_ID --config worker/wrangler.toml
   npx wrangler secret put STRAVA_CLIENT_SECRET --config worker/wrangler.toml
   ```
   Il Worker usa il secret solo per scambiare, rinnovare e revocare i token; il `client_id` (pubblico) arriva al browser da `/strava/config`, quindi non serve ricompilare il sito. Senza secret la sezione Strava dice "non configurato". Token e attività restano nel `localStorage` del browser. In sviluppo l'origine (es. `http://localhost:5173`) deve essere in `ALLOWED_ORIGINS`.
2. **GitHub** → Settings → Secrets and variables → Actions: `PAT_WMS_PROXY` = URL del Worker stampato da wrangler, es. `https://alpine-earth-pat-proxy.<sottodominio>.workers.dev` (non il solo sottodominio; come *Variable* o *Secret*; l'URL non è riservato, finisce nel JS pubblico).
3. **GitHub** → Settings → Pages → Source: *GitHub Actions*.

**Immagini Esri in tutto il mondo (facoltative)**: servono una chiave gratuita di ArcGIS Location Platform. Si crea un account su location.arcgis.com, poi una "API key" con il solo privilegio *Basemaps*, i referrer `https://marcorobol.github.io/*` (e `http://localhost:*` per lo sviluppo) e la scadenza (al massimo un anno). Con la fatturazione a consumo spenta, oltre la quota gratuita (2 milioni di tessere al mese) il servizio si ferma e non addebita nulla. La chiave va nel secret di repo `ESRI_API_KEY` (`gh secret set ESRI_API_KEY`) e, in locale, in `.env.local` come `VITE_ESRI_API_KEY=…` (file escluso da Git). Finisce comunque nel JS pubblico, come ogni chiave usata dal browser: la protegge il limite sui referrer. Senza chiave il layer non esiste.

**Statistiche delle visite**: Cloudflare Web Analytics (senza cookie, nessun tracciamento tra siti). Lo script è aggiunto solo alle build con `CF_WEB_ANALYTICS_TOKEN` (impostato nel workflow Pages; token pubblico del sito), quindi `npm run dev` e `npm run preview` non vengono contati. Dati: dashboard Cloudflare → Analytics & Logs → Web Analytics. Informativa sulla privacy: `privacy.html` (collegata dal Menu); aggiornarla se si aggiungono servizi esterni. Plugin: `scripts/vite/webAnalytics.ts`.

Senza `PAT_WMS_PROXY` il sito funziona, ma il layer Trentino 2015 dà errori di tessera (resta Sentinel-2 sotto). Build locale equivalente: `BASE_PATH=/AlpineEarth3D/ VITE_PAT_WMS_PROXY=<url> npm run build`.

### Terreno Trentino 0,5 m (facoltativo)

Il LiDAR PAT è distribuito in fogli ASCII da 500 m, non come servizio: va convertito in tessere locali. Con i fogli in `data/raw/tn-lidar-2014-dtm-05/` (vedi SOURCES.md per URL e licenza CC BY 4.0):

```bash
npm run tiles:tn
```

Genera `data/tiles/tn-dtm-05/` (fuori da Git). Per il DSM (edifici e alberi) in locale basta una cartella di fogli di una zona (vedi sotto, `npm run tiles:fetch`); `data/raw/tn-lidar-2014-dsmfirst-05/` è la cache di tutti i fogli e non va passata intera:

```bash
npm run tiles:tn -- data/raw/tn-dsmfirst-sella-1 data/tiles/tn-dsm-05
```

Le tessere sono servite da `npm run dev`/`npm run preview` su `/local-dem`. Senza tessere il visualizzatore usa le altre fonti.

**DSM Trentino sul sito pubblicato** (GitHub Pages non può ospitare le tessere): le zone di `src/config/demArchives.ts` (Sella-Pordoi-Canazei, Marmolada, Catinaccio-Vajolet, Pale di San Martino) diventano archivi PMTiles nel bucket R2 `alpine-earth-dem`, serviti dal Worker su `/dem/<id>.pmtiles` con richieste Range, solo alle origini ammesse. L'app legge un archivio solo quando la vista entra nella sua zona. Passi, dalla radice del repo:

```bash
npm run tiles:fetch
```

Dal 2026-12-09 non ci sono zone (`TN_DSM_ZONES` vuoto): la procedura serve per riaggiungerne una. Scarica i fogli DSM First delle zone (cache in `data/raw/tn-lidar-2014-dsmfirst-05/`, fogli fuori copertura in `missing.txt`) e prepara una cartella per archivio: le zone con `parts` > 1 sono divise in fasce est-ovest con una colonna di fogli in comune. Poi, per ogni archivio (`MAXZ=17` per le zone con `maxzoom: 17`):

```bash
MAXZ=18 npm run tiles:tn -- data/raw/tn-dsmfirst-sella-1 data/tiles/tn-dsm-sella-1
```

```bash
npm run tiles:pack -- data/tiles/tn-dsm-sella-1 data/tiles/tn-dsm-sella-1.pmtiles
```

```bash
npx wrangler r2 object put alpine-earth-dem/tn-dsm-sella-1.pmtiles --file data/tiles/tn-dsm-sella-1.pmtiles --content-type application/vnd.pmtiles --remote --config worker/wrangler.toml
```

**DTM 0,5 m delle stesse zone** (terreno nudo per "Alta definizione"): `npm run tiles:fetch -- --dtm` scarica i fogli DTM (cache `data/raw/tn-lidar-2014-dtm-05/`, cartelle `data/raw/tn-dtm-<zona>`), poi gli stessi tre passi con i nomi `tn-dtm-…` (es. `MAXZ=18 npm run tiles:tn -- data/raw/tn-dtm-sella-1 data/tiles/tn-dtm-sella-1`). Gli id sono ricavati dalle zone DSM (`dtmArchiveIds` in `demArchives.ts`).

**Tutto il Trentino a z16** (~1,6 m/px, sotto le zone a piena risoluzione): `npm run tiles:region` scarica a blocchi i 25.201 fogli dell'indice ufficiale (194 GB), calcola z16 come media delle celle 0,5 m sotto ogni pixel e z15–z12 dentro ogni blocco z12, e cancella ogni foglio dopo l'ultimo blocco che lo usa (riprende da dove si è fermato: marcatori in `data/tiles/tn-dsm-region/.done/`). Con `--dtm` (`npm run tiles:region -- --dtm`) fa lo stesso per il DTM (terreno nudo) in `data/tiles/tn-dtm-region/`. Poi il formato compatto, quote arrotondate a 10 cm e WebP senza perdita (Python con Pillow e numpy):

```bash
python -I scripts/dem/compact_tiles.py data/tiles/tn-dsm-region data/tiles/tn-dsm-region-c
python -I scripts/dem/compact_tiles.py data/tiles/tn-dtm-region data/tiles/tn-dtm-region-c
npm run tiles:region:pack                # archivi tn-dsm-c16-NN.pmtiles, rigenera src/config/tnDsmRegion.ts
npm run tiles:region:pack -- --dtm       # archivi tn-dtm-c16-NN.pmtiles, rigenera src/config/tnDtmRegion.ts
```

Gli archivi stanno sotto i 300 MiB e si caricano come sopra. Su una cartella di PNG (senza `.webp`) il pacchetto fa archivi PNG `tn-dsm-z16-NN`, come la prima versione.

**Sentieri OpenStreetMap delle Alpi e di Lyngen** (numeri dei percorsi, difficoltà, ferrate): scaricare `https://download.geofabrik.de/europe/alps-latest.osm.pbf` (2,3 GB) in `data/raw/osm/` e, per Lyngen, una richiesta Overpass (sentieri, forestali, piste e percorsi nel riquadro 19,3–20,9 E, 69,2–70,1 N, con i loro nodi) in `data/raw/osm/lyngen/lyngen.osm`; poi
```sh
python3 -m venv /tmp/osmvenv && /tmp/osmvenv/bin/pip install osmium
/tmp/osmvenv/bin/python -I scripts/osm/extract_trails.py data/raw/osm/alps-latest.osm.pbf data/work/trails-alps.geojsonl
/tmp/osmvenv/bin/python -I scripts/osm/extract_trails.py data/raw/osm/lyngen/lyngen.osm data/work/trails-lyngen.geojsonl
# di Lyngen solo le linee con almeno un punto nel riquadro (la richiesta porta anche percorsi lunghi che escono)
python3 -I scripts/osm/clip_bbox.py data/work/trails-lyngen.geojsonl data/work/trails-lyngen-box.geojsonl 19.3 69.2 20.9 70.1
cat data/work/trails-alps.geojsonl data/work/trails-lyngen-box.geojsonl > data/work/trails-alps-lyngen.geojsonl
npm run tiles:trails -- data/work/trails-alps-lyngen.geojsonl data/tiles/osm-trails.pmtiles   # ~2 min, ~3,3 GB di RAM
npx wrangler r2 object put alpine-earth-dem/osm-trails.pmtiles --file data/tiles/osm-trails.pmtiles --content-type application/vnd.pmtiles --remote --config worker/wrangler.toml
```
In sviluppo si può provare un archivio locale (servito con richieste Range) con `VITE_OSM_TRAILS_URL=http://…/osm-trails.pmtiles npm run dev`.

**Itinerari di scialpinismo Camptocamp** (Alpi e Lyngen, ~15.800 itinerari; ~160 richieste per gli elenchi più una per ogni itinerario con traccia, ~3.500, con pausa: qualche ora; riprendibile, la cache resta in `data/raw/c2c`):
```sh
python3 -I scripts/c2c/fetch_skitours.py data/raw/c2c data/work/c2c-skitours.geojsonl   # --cache-only: niente richieste, solo la cache
npm run tiles:c2c -- data/work/c2c-skitours.geojsonl data/tiles/c2c-skitours.pmtiles
npx wrangler r2 object put alpine-earth-dem/c2c-skitours.pmtiles --file data/tiles/c2c-skitours.pmtiles --content-type application/vnd.pmtiles --remote --config worker/wrangler.toml
```
In sviluppo: `VITE_C2C_SKITOURS_URL=/local-dem/c2c-skitours.pmtiles`.

**Tracce dei topo di skitour.fr** (tutti i massicci): serve una chiave dell'API (pagina del profilo su skitour.fr) in `.env.local` come `SKITOUR_API_KEY` (senza `VITE_`: non deve finire nel sito). Le fasi si riprendono da dove si erano fermate:
```sh
set -a; . ./.env.local; set +a
python3 -I scripts/skitour/fetch_topos.py data/raw/skitour lists      # ~210 richieste API, elenchi per massiccio
python3 -I scripts/skitour/fetch_topos.py data/raw/skitour details    # 1 richiesta API per topo con traccia, al più 600 per volta (quota 1000/24 h)
python3 -I scripts/skitour/fetch_topos.py data/raw/skitour gpx        # file GPX dal sito, uno al secondo, senza chiave
python3 -I scripts/skitour/fetch_topos.py data/raw/skitour geojsonl   # linee semplificate senza tempi
npm run tiles:skitour -- data/raw/skitour/skitour-topos.geojsonl data/tiles/skitour-topos.pmtiles
npx wrangler r2 object put alpine-earth-dem/skitour-topos.pmtiles --file data/tiles/skitour-topos.pmtiles --content-type application/vnd.pmtiles --remote --config worker/wrangler.toml
```
In sviluppo: `VITE_SKITOUR_FR_URL=/local-dem/skitour-topos.pmtiles npm run dev`.

**Itinerari di scialpinismo dei club alpini** (Austria e Alto Adige, Svizzera, Francia; non l’Italia, licenza privata): scaricare i sei GeoJSON di https://github.com/skitourenguru/Routes in `data/raw/skitourenguru/`, poi `npm run tiles:club -- data/raw/skitourenguru data/tiles/club-ski.pmtiles` e `npx wrangler r2 object put alpine-earth-dem/club-ski.pmtiles --file data/tiles/club-ski.pmtiles --content-type application/vnd.pmtiles --remote --config worker/wrangler.toml`. In sviluppo si usa il file in `data/tiles`.

Il bucket (`npx wrangler r2 bucket create alpine-earth-dem`) va creato prima del deploy del Worker, che ha il binding `DEM_BUCKET` in `worker/wrangler.toml`. wrangler carica al più 315 MB per file: per questo le zone grandi sono divise in parti. Per aggiungere una zona: una voce in `demArchives.ts` (app e Worker la leggono da lì), i quattro passi sopra, poi il deploy. Prova in locale con R2 simulato: `npx wrangler r2 object put … --local`, `npx wrangler dev --config worker/wrangler.toml`, poi `WORKER_DEV_TARGET=http://127.0.0.1:8787 VITE_PAT_WMS_PROXY=/cf-worker VITE_LOCAL_DEM=off npm run dev`. Confronto quantitativo con Mapterhorn (server avviato): `node scripts/measure-dem.mjs`.

### Prototipo CesiumJS

Con `npm run dev` aperto: http://localhost:5173/cesium.html (anche dal Menu, "Apri questa vista nel prototipo CesiumJS"). Stesso DEM HD e stesse ortofoto; parametri `?m=129|257` (campioni per lato dell'heightmap), `?sse=2` (errore ammesso in pixel), `?terrain=hd|mapterhorn`; l'hash è quello di MapLibre. Misure a confronto: `node scripts/compare-renderers.mjs` (risultati in PROJECT.md).

Interfaccia nella vista Cesium (stessi componenti di MapLibre; 2026-12-15): ricerca, pulsanti a destra (nomi, sentieri e strade, edifici e alberi), Livelli, Menu e attribuzioni compatte. Livelli: scelta delle fotografie (stessi insiemi di MapLibre), **Pendenze**, **Sole e ombre** (timeline con data e ora del luogo, sole nel cielo, stessi calcoli dal DEM di MapLibre) e, in Svizzera, i **3D Tiles di swisstopo** (edifici, ponti e funivie, vegetazione: gratuiti e senza chiave, vedi SOURCES.md). Non serve nessun token Cesium ion; con `VITE_CESIUM_ION_TOKEN` in `.env.local` (solo sviluppo locale, piano Community per uso personale non commerciale) compaiono anche gli edifici OSM e la mesh fotorealistica di Google tramite ion.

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

Usa Playwright con Chromium headless (rendering software SwiftShader): apre 7 viste (Sella, Sassolungo, Selva, Sass Pordoi, Canazei), salva screenshot e `report.json` in `screenshots/` (ignorata da Git). Prima volta: `npx playwright install chromium` (~125 MB di download). I frame/s misurati così non rappresentano una GPU reale.

## Uso

- Trascina per spostarti, tasto destro (o Ctrl + trascina) per ruotare e inclinare attorno al punto cliccato, che resta fermo sullo schermo, rotellina per lo zoom.
- Pulsante posizione (colonna a destra, sotto lo zoom): chiede il permesso al browser, porta la mappa sulla tua posizione e la segue con un punto blu e il cerchio di precisione; di nuovo: ricentra; con la mappa già centrata: disattiva. Funziona solo in HTTPS o su localhost.
- Colonna a destra: zoom, rotazione, bussola (clic = nord), inclinazione. Il rilievo è sempre in scala reale (nessuna esagerazione verticale).
- Titolo in alto: la località al centro della vista. Cliccalo o premi "/" per cercare cime, paesi e rifugi (Photon, dati OSM). A campo vuoto mostra la cronologia dei luoghi scelti (all'inizio i luoghi del prototipo, poi i più recenti in cima, massimo 30); "×" o Maiusc+Canc toglie una voce. La cronologia resta solo nel browser (localStorage).
- Tasti: frecce per spostarsi, Q/E ruotano, W/S inclinano.
- Colonna a destra: posizione e Condividi (link con inquadratura, terreno, strati, sole e l'itinerario o la traccia della scheda aperta: menu di condivisione del sistema dove c'è, altrimenti copia negli appunti), bussola (tocco: nord), interruttori per edifici e alberi in rilievo, sentieri e strade in un solo pulsante (con i numeri SAT/AVS), nomi, curve di livello e ombreggiatura, pendenze (vedi sotto), "Migliora la qualità" (dopo una conferma: mesh 2× più fitta e foto lontane più nitide, circa 2,5× dati; solo per la sessione), inclinazione.
- "Livelli": fotografie disponibili nella zona guardata ("Migliore per zona", archivio, "Tutto il mondo": Esri World Imagery con la chiave, Sentinel-2 2024 senza nubi; "Solo rilievo" senza foto con ombreggiatura; "Satellite live (Sentinel-2, ultimi passaggi)": Sentinel-2 10 m di una data scelta tra i passaggi degli ultimi 90 giorni sul centro della vista, con la nuvolosità della scena di 110 km; "Stagioni": la stessa fonte in uno dei 12 mesi completi più recenti, nel giorno con meno nubi sulla scena; in tutto il mondo), terreno automatico (il dato più fine disponibile, altrimenti Mapterhorn) (nomi da OpenFreeMap, curve di livello fino a 20 m).
- Menu (pulsante con le tre linee in alto a sinistra, prima della ricerca): attività personali, uso offline, "Avanzate" (qualità e misure di prestazione), in sviluppo la simulazione del terreno, collegamenti al prototipo CesiumJS e all'informativa sulla privacy. Si apre al posto di Livelli; sul telefono è un foglio in basso come Livelli.
- Riga delle fonti in basso: prima, in evidenza, i nomi di foto e terreno al centro (es. "Ortofoto Alto Adige 2023 · DTM Alto Adige 2,5 m"), poi i titolari delle sole fonti nella vista. Un tocco apre l'elenco completo: in testa risoluzione, data e origine di foto e terreno, poi le licenze (`src/ui/centerInfo.ts`, `src/map/credits.ts`, `src/ui/credits.ts`).

- Menu → "Le mie attività": "Importa attività" (o trascina i file sulla mappa) con l'archivio di Strava o file GPX, FIT, TCX (anche `.gz`) di Garmin, Komoot, Suunto e altri; tracce colorate per sport sul terreno 3D (tocco: nome, sport, data, km, dislivello, tempo; "View on Strava" se l'id è noto), "Mappa di calore", "Inquadra le tracce", "Elimina le attività importate". I file sono letti solo nel browser (Web Worker) e le tracce, semplificate a 5 m, restano in IndexedDB; nulla viene inviato (salvo il caricamento su Intervals.icu, se lo confermi). Per avere l'archivio di Strava: su strava.com, Impostazioni → Il mio account → "Scarica o elimina il tuo account" → "Richiedi un archivio" (nell'aiuto di Strava, in inglese: "Download your account" → "Get Started" → "Request download"; le voci italiane possono differire); dopo qualche ora arriva un'email con il link a un `.zip` con `activities.csv` e la cartella `activities/` (file `.fit.gz`, `.gpx.gz`, `.tcx.gz`). Si importa il `.zip` così com'è, senza estrarlo (anche più `.zip` o file singoli insieme). Codice in `src/activities/`.
- Menu → "Le mie attività Strava" (solo se il Worker ha i secret Strava; creare l'app API Strava ora richiede un abbonamento a pagamento, quindi di norma nascosta): "Collega Strava", poi tracce colorate per sport sul terreno 3D (tocco: nome, data, distanza, dislivello, "View on Strava"), "Mappa di calore", "Inquadra le tracce", "Aggiorna", "Scollega" (revoca e cancella i dati dal browser). Le attività si riscaricano dopo 48 ore e si cancellano dopo 7 giorni (regole Strava). Codice in `src/strava/`.
- Menu → "Le mie attività Intervals.icu": "Collega Intervals.icu" (sola lettura, o anche caricamento con l'interruttore acceso), poi le attività con percorso compaiono in «Le mie attività» come terza fonte (tocco: dispositivo e "Apri su Intervals.icu"). "Carica attività", o qualunque importazione da file, propone di inviare a Intervals.icu gli originali che là mancano, anche un intero archivio di Strava: chiede conferma, salta le attività con la stessa ora di partenza (± 2 minuti), si può interrompere e riprendere importando di nuovo gli stessi file. "Scollega" revoca e cancella i dati dal browser. Tutto fra browser e Intervals.icu (OAuth con PKCE, senza Worker né secret). Nella pagina dell'app su Intervals.icu servono: client pubblico, e fra i Redirect URLs `https://marcorobol.github.io/AlpineEarth3D/` e `http://localhost:5173/` (la porta non conta). Codice in `src/intervals/`.

Le preferenze sono salvate nel browser (localStorage); la posizione della camera nell'URL.

### Pendenze
- «Stazioni» (Livelli): misure in quota di Meteotrentino e, tramite `/stations` del Worker, del file di valanghe.report (Servizi valanghe di Bolzano e Tirolo e altri gestori CC BY 4.0).
- «Edifici e alberi in rilievo» (DSM): Trentino (~1,6 m, archivi propri), Alto Adige (WCS provinciale, 0,5/2,5 m) e Svizzera (swissSURFACE3D Raster di swisstopo, OGD, © swisstopo, letto a 2 m), quest'ultima a richiesta dai COG con richieste Range e solo da zoom 14: nessun archivio proprio, nessun download preventivo (misurato a Interlaken su schermo da telefono: 23 MB a z14 dall'alto, 8 MB a z15 dall'alto, 17 MB a z15 inclinato). Non funziona offline.
- **Bollettino valanghe** (Livelli, «Sul terreno»): Tirolo, Alto Adige e Trentino da avalanche.report (CC BY 4.0); zone colorate col grado massimo, tocco per il testo ufficiale. Non sostituisce il bollettino originale.
- **Neve** e **Neve bagnata** (Livelli, «Sul terreno»): prodotti Copernicus HR-S&I tramite il Worker (`/snow/`), con la data dell'ultimo passaggio; per lo sviluppo, finché il Worker non è distribuito, `wrangler dev --remote` e `WORKER_DEV_TARGET`.
- **Meteo** (nuvola nella colonna a destra): mappe di pioggia, neve e vento sulle Alpi (file Open-Meteo, modelli ICON 2I e ICON-CH2) con cursore delle ore e scelta del giorno; alzando il pannello, previsione oraria del centro della vista. Solo uso non commerciale. Licenza dell'app pubblicata: GPL-2.0 (NOTICE.md).
- **Bici**, **Scialpinismo** e **Alpinismo** si accendono da Livelli, gruppo «Itinerari» (uno alla volta).
- **Quota di un punto**: tieni premuto sulla mappa (clic destro sul computer): quota, pendenza, direzione del pendio, fonte del terreno, coordinate e condivisione.
- **Esposizione** (Livelli, «Sul terreno»): colore secondo il punto cardinale verso cui scende il pendio (oltre 15°), calcolata dal DTM; blu verso nord, rosso verso sud, chiaro a est e scuro a ovest, con la rosa dei venti come legenda. Si alterna con le Pendenze.
- Interruttore "Pendenze" nella colonna a destra: inclinazione calcolata nel browser dal DTM (terreno nudo), anche quando edifici e alberi sono visualizzati in rilievo. Con il DSM visibile possono servire richieste aggiuntive per il DTM. Si accende insieme l'ombreggiatura.
- Legenda accanto a Livelli, solo con lo strato acceso: striscia delle classi in gradi e pulsante per alternare "Pendenza" (verde → viola) e ">30°" (sotto i 30° si vedono le foto). La scelta resta salvata; cambiarla ricolora le tessere già calcolate.
- La colorazione predefinita è «>30°»; una scelta precedente salvata nel browser viene mantenuta. La pendenza è stimata su circa 10 m, da zoom 10 in su. È indicativa: non serve a valutare il rischio di valanghe.

### Uso offline
- Il sito è un'app installabile (manifest e icone in `public/`). Il service worker (`src/sw/sw.ts`, compilato in `sw.js` da `scripts/vite/serviceWorker.ts`) esiste solo nella build: si prova con `npm run build` e `npm run preview`, non con `npm run dev`.
- All'installazione salva il codice del sito (elenco `precache.json` generato dalla build, prototipo Cesium escluso). Le pagine si chiedono prima alla rete (4 s), poi alla copia.
- Ogni tessera di immagini, terreno e nomi già vista resta nel browser per 30 giorni (Sentinel-2 delle date recenti 1 ora), fino a circa 30.000 voci; senza rete si usa anche la copia scaduta. Regole in `src/sw/policy.ts`.
- Menu → "Uso offline": spazio occupato, "Non cancellare i dati salvati" (`navigator.storage.persist`) e "Svuota le tessere salvate"; ogni zona scaricata compare in "Aree salvate" con anteprima e si elimina da sola. Senza rete si vedono solo le zone già visitate o scaricate.
- "Scarica questa zona" (stesso pannello): l'area dello schermo vista dall'alto, allargata del 50%, dal livello 8 fino al dettaglio scelto (zoom 10–18). "Calcola" mostra tessere per fonte e peso stimato (media delle tessere già salvate per server, altrimenti valori indicativi); "Scarica" le chiede con 6 richieste contemporanee e al massimo una ogni 75 ms per server (sotto il limite di 1200/min di swisstopo), con barra di avanzamento e "Annulla". Fonti: quelle degli strati visibili (fotografie del set scelto, terreno attivo, nomi, curve) tranne il Satellite del giorno. Massimo 20.000 tessere per volta. Codice in `src/offline/tiles.ts` (calcoli, testati) e `src/offline/download.ts`.

### Aprire una posizione ricevuta (WhatsApp, Google Maps, altre app)
- Solo Android con Chrome: installa l'app dal sito pubblicato (menu ⋮ → "Installa app" / "Aggiungi a schermata Home"). Da quel momento "Alpine 3D" compare nel menu Condividi di Android.
- Da WhatsApp: apri la posizione ricevuta (si apre Google Maps), poi Condividi → Alpine 3D. Funziona anche condividendo direttamente un messaggio con un link di mappa o delle coordinate (tieni premuto il messaggio → Condividi). La mappa vola sul punto e mostra un segnaposto con il nome; tocca il segnaposto per le coordinate o per toglierlo.
- Link riconosciuti: `geo:`, Google Maps (anche i link brevi `maps.app.goo.gl`, risolti dal Worker), Apple Maps, OpenStreetMap, Komoot e altri link con le coordinate, coordinate scritte (`46.50921, 11.82512` o `46°30'33"N 11°49'30"E`). Regole e test in `src/lib/sharedLocation.ts` e `tests/sharedLocation.test.ts`.
- Per provarlo in locale senza telefono: `http://localhost:5173/?text=https%3A%2F%2Fmaps.google.com%2F%3Fq%3D46.50921%2C11.82512` oppure `/?geo=geo%3A46.47%2C11.86`.
- Il menu "Apri con" dei link `maps.google.com` e dei link `geo:` su Android non può elencare un'app web: vedi Limiti noti.

## Struttura

- `src/config/sources.ts`: catalogo sorgenti (URL, licenza, attribuzione, risoluzione e date dichiarate, stagione, stato di verifica), combinazioni fotografiche, luoghi.
- `src/dem/`: DEM Alta definizione. `ascii.ts` (lettura ESRI ASCII, mosaico, piramide), `layers.ts` (strati WCS e Terrarium XYZ), `grid.ts` (campionamento bilineare con NoData, fusione per priorità), `hdProtocol.ts` (protocolli `hddem://` e `hddsm://` per MapLibre). `slope.ts` (pendenza di una griglia di quote: finestra di circa 10 m, margini dalle tessere vicine; funzioni pure) e `slopeTiles.ts` (protocolli `hdslope://` e `hdslopedsm://`: tessere colorate derivate dalle tessere DEM già in cache). `src/config/slopePalettes.ts`: le due colorazioni.
- `src/lib/`: funzioni pure (Web Mercator, UTM 32N con proj4, Terrarium, filtro "nessun dato", cache e limitatore di concorrenza).
- `src/map/`: stile MapLibre, protocollo per il WMS PAT, copertura reale delle fonti al centro. `src/lib/patUrl.ts`: scelta del proxy PAT (Vite oppure Worker da `VITE_PAT_WMS_PROXY`).
- `worker/`: Cloudflare Worker (`index.ts` instrada): proxy CORS per il WMS PAT (`patProxy.ts`), tessere Sentinel-2 datate dal CDSE (`s2.ts`), archivi DEM PMTiles dal bucket R2 (`dem.ts`), link brevi di mappe condivise risolti nel link completo (`shortLink.ts`, `/link`) e token Strava (`strava.ts`). `src/activities/`: importazione da file (ZIP, gzip, GPX/TCX, FIT, activities.csv, semplificazione, Web Worker, IndexedDB) e strati/popup comuni delle tracce. `src/strava/`: polilinee, attività → GeoJSON, copia locale, client OAuth/API, strati e controllore. `scripts/lib/pmtiles.ts`: scrittore PMTiles v3. `src/lib/s2.ts`: date dei passaggi dal catalogo STAC.
- `src/cesium/`: prototipo CesiumJS (provider di terreno dal DEM HD, conversione della camera MapLibre, strati derivati dal DEM in `demProvider.ts`, pannello e sole in `features.ts`, 3D Tiles swisstopo in `swisstopo.ts`). `src/dem/setup.ts` crea il DEM HD condiviso dai due renderer.
- `src/ui/`: componenti dell'interfaccia (titolo/luoghi, controlli, Livelli, foto e terreno al centro, avvisi, misure).
- `tests/`: test unitari (Vitest). `scripts/smoke.mjs`: verifica visiva con Playwright. `scripts/build-tn-tiles.ts`: tessere Trentino. `scripts/measure-dem.mjs`: confronto tra strati DEM. `scripts/vite/localDem.ts`: server delle tessere locali.

## Misure
Dal Menu ("Avanzate") si attivano le misure: frame al secondo, primo caricamento, zoom, tessere DEM HD create e tempo medio per tessera. La "risoluzione" mostrata per le fonti è quella dichiarata dal fornitore; la geometria 3D di MapLibre è più grossolana (mesh 128 × 128 per tessera, vedi SOURCES.md).

## Limiti noti
- Dati locali solo per l'area di prova Trentino 2 × 2 km al Sass Pordoi; il resto in streaming da servizi pubblici.
- Ortofoto dei paesi confinanti (Svizzera, Austria, Baviera, Alpi francesi) dai servizi nazionali; il bianco di "nessun dato" viene tolto, quindi un nevaio bianco piatto e molto esteso può mostrare Sentinel-2 sotto. Svizzera e Austria da z10, Francia da z13; Slovenia non ancora (proiezione diversa).
- Ortofoto recenti di Trentino e Veneto da AGEA (2023 e 2024, 20 cm), senza mese di volo dichiarato; l'ortofoto provinciale del Trentino resta ferma al 2015 (set "Trentino 2015").
- Immagini stagionali datate solo da Sentinel-2 (10 m): nessuna ortofoto invernale ad alta risoluzione. La nuvolosità indicata è della scena intera, non della vista. Quota CDSE gratuita: circa 200 viste nuove al mese.
- Ortofoto TN alle basse risoluzioni: nevai/ghiacciai estesi che toccano il bordo della tessera possono mostrare il layer sottostante (effetto del filtro "nessun dato").
- Ortofoto TN fuori dal confine provinciale (es. Pordoi verso il Veneto): il riempimento bianco del WMS viene tolto anche a piena risoluzione, e lì si vede Sentinel-2 a 10 m. Neve sovraesposta perfettamente piatta, se tocca il bordo della tessera per più di 512 px, verrebbe trattata allo stesso modo.
- Pareti verticali con texture stirata (ortofoto 2D su DEM).
- DEM Alta definizione: 0,5 m nei fondovalle dell'Alto Adige e nell'area di prova al Sass Pordoi; altrove 2,5 m (Alto Adige) o Mapterhorn 5 m (Trentino). Al bordo dell'area di prova possono vedersi piccoli gradini (dev. std 1,9 m rispetto al 5 m).
- Lyngen Alps (Norvegia): terreno Kartverket 0,5 m solo da zoom 16 (sotto, Mapterhorn 1 m dalla stessa fonte). Le ortofoto norvegesi (Norge i bilder) non sono aperte.
- Esri World Imagery (solo con la chiave Esri nella build): da z12 in tutto il mondo, sotto le ortofoto ufficiali; risoluzione e data variabili e non mostrate. Non disponibile offline (il contratto ammette solo la cache di 24 h). Esaurita la quota mensile gratuita (2 milioni di tessere) si torna a Sentinel-2 fino al mese dopo.
- Le tessere locali non sono incluse in `dist/`: servono `npm run dev` o `npm run preview`.
- Offline si vedono solo le zone già visitate (o scaricate), ai livelli di zoom già caricati; la ricerca dei luoghi e il "Satellite del giorno" di date mai viste richiedono la rete.
- Posizioni condivise: solo Android con Chrome e l'app installata (Web Share Target); iPhone/iPad (Safari) e Firefox non permettono a un'app web di ricevere condivisioni. L'app non compare nel menu "Apri con" di Android per i link `maps.google.com` né per i link `geo:` (solo le app native possono registrarli; `protocol_handlers` per `geo:` funziona solo con Chrome desktop). I link brevi richiedono la rete e il Worker; se portano a un indirizzo senza coordinate la posizione è cercata per nome e va verificata.
- Attività da file: il formato di `activities.csv` non è documentato da Strava (colonne riconosciute: quelle inglesi note da parser di terzi e alcune varianti italiane ipotetiche; altrimenti nome dal file, sport dal file, misure calcolate). Dislivello e tempo in movimento calcolati dai file sono stime. Non provato con un archivio Strava reale: solo archivi generati con la stessa struttura. Le tracce restano nel browser finché non le elimini o non cancelli i dati del sito.
- Strava: tracce dalla polilinea riassuntiva (semplificata da Strava), non dal GPS completo; al più 4.000 attività per scaricamento e circa 1.500–5.000 nel browser (spazio del `localStorage`); con molte attività il limite di 100 letture ogni 15 minuti dell'applicazione può interrompere lo scaricamento (si riprova con "Aggiorna"). Provato con un account Strava reale (2026-12-14): il collegamento e le tracce funzionano.
- Le tessere HD richiedono 1–2 s ciascuna (rete inclusa): il primo caricamento è più lento che con Mapterhorn.
- Pendenze: stima su circa 10 m (finestra adattata allo zoom); da zoom 10 in su, e lontano (tessere z10–z12, 26–210 m per pixel) è una media sull'area. L'aspetto cambia dove cambia la fonte del terreno (al Piz Boè: DTM Bolzano 2,5 m contro Mapterhorn 5 m lungo il confine di provincia). Il fallback Mapterhorn è un mosaico: fuori dalle coperture DTM non è garantita l'assenza di vegetazione o edifici nei dati originali. Vicino ai buchi del dato la finestra si restringe e la stima è più grossolana. Confrontata con la pendenza ufficiale della Provincia di Bolzano su una sola finestra (Sassolungo): come a schermo a z15 errore assoluto medio 1,3° (SOURCES.md).

## Licenza

Codice sotto licenza GPL-2.0-or-later (vedi `LICENSE` e `NOTICE.md`). Ortofoto e dati altimetrici non fanno parte del codice: restano sotto le licenze delle rispettive fonti, elencate in `SOURCES.md` (EOxCloudless solo per uso non commerciale).

Dati derivati distribuiti con il sito, non coperti dalla licenza del codice:

- Archivio `c2c-skitours.pmtiles` (servito dal Worker su `/dem/c2c-skitours.pmtiles`), copia ridotta degli itinerari di scialpinismo di [Camptocamp.org](https://www.camptocamp.org) (autori: contributori di Camptocamp.org; per ogni itinerario `https://www.camptocamp.org/routes/<id>`). Testo e dati [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), coordinate anche [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) ([licenze di Camptocamp](https://www.camptocamp.org/articles/106728)); la copia resta sotto le stesse licenze. Modifiche: solo scialpinismo nei riquadri dello script (Alpi e Lyngen), campi scelti, tracce semplificate a 15 m, coordinate in lon/lat, in tessere vettoriali. Si rifà con `scripts/c2c/fetch_skitours.py` e `scripts/build-c2c-tiles.ts` (vedi sopra).
- Archivio dei sentieri `osm-trails.pmtiles` (servito dal Worker su `/dem/osm-trails.pmtiles`): database derivato da [OpenStreetMap](https://www.openstreetmap.org/copyright), © contributori OpenStreetMap, sotto [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Come chiede l'ODbL (4.6) per l'uso pubblico di un database derivato, si mette a disposizione il metodo per rifarlo dall'estratto Geofabrik: `scripts/osm/extract_trails.py` e `scripts/build-trail-tiles.ts` (comandi sopra). Il Worker serve il file solo alle origini ammesse.
- Archivio `skitour-topos.pmtiles` (servito dal Worker su `/dem/skitour-topos.pmtiles`): tracce dei topo di scialpinismo di [skitour.fr](https://skitour.fr) e dei loro autori (per ogni topo `https://skitour.fr/topos/<id>`, autore nella scheda), dati collaborativi [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) ([condizioni dell'API](https://skitour.fr/api/)); l'archivio è un adattamento sotto la stessa licenza. Modifiche: solo i topo con traccia GPX, tracce semplificate a ~5 m, coordinate a 5 decimali, tolti tempi, quote e dati dei sensori, campi scelti. Si rifà con `scripts/skitour/fetch_topos.py` e `scripts/build-skitour-tiles.ts` (comandi sopra). Uscite, testi e foto di skitour.fr (CC BY-NC-ND 4.0) non sono copiati.
- Archivio `club-ski.pmtiles`: © ÖAV, DAV, AVS (Austria, Alto Adige, Baviera) e © Petzl Foundation con Skitourenguru GmbH (Francia), [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/); Svizzera da swisstopo e Club Alpino Svizzero (dati aperti). Da https://github.com/skitourenguru/Routes, geometrie non modificate (solo riproiettate e in tessere).
- Le tracce delle uscite Camptocamp (CC BY-NC-ND 3.0) non sono copiate: il Worker le passa così come sono quando si apre la scheda, con autore e licenza di ciascuna.

## App Android (prova)

Servono JDK 21 e l'SDK di Android (`platforms/android-37.0`, `build-tools/37.0.0`, `platform-tools`; licenza di Google, accettata dall'utente il 2027-01-01). `VITE_PAT_WMS_PROXY=<indirizzo del Worker> npm run build && node scripts/app-prune.mjs && npx cap sync android`, poi in `android/`: `./gradlew assembleDebug`.
