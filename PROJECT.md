# Alpine Earth 3D — dossier di progetto

## Obiettivo
Visualizzatore personale delle montagne in 3D, ispirato a FATMAP, con priorita assoluta a Trentino-Alto Adige e Dolomiti (non Friuli). Massimizzare dettaglio geometrico e fotografico rispetto alle soluzioni commerciali, con immagini reali di stagioni diverse ove disponibili. Nessuna distribuzione commerciale prevista. Preferire dati aperti, controllo locale e costi contenuti. Nome provvisorio.

## Fonti e risultati della ricerca preliminare
Le risoluzioni riportate sono indicative, da verificare nei metadati delle singole tessere; non sono garanzie di copertura, precisione verticale o risoluzione effettiva del renderer. I link e le affermazioni raccolti nella conversazione precedente non sono stati tutti ricontrollati in questa consegna.

| Fonte | Dati / ruolo | Riferimento |
|---|---|---|
| Provincia di Trento | LiDAR 2014/2018, DTM/DSM fino a 0,5 m, LAZ; ortofoto (campagna 2015 da verificare) | https://www.provincia.tn.it/News/Approfondimenti/Rilievo-Lidar-del-territorio-della-Provincia-di-Trento |
| Provincia di Bolzano | DTM 2,5 m generale; 0,5 m in alcune aree, non assumere copertura alpina completa; DSM ghiacciai 2023 da verificare | https://data.civis.bz.it/it/dataset/?tags=LiDAR |
| Alto Adige ortofoto | Campagne 2003, 2006, 2008, 2011, 2014-15, 2020, 2023 da verificare; date dei singoli voli | https://natura-territorio.provincia.bz.it/it/ortofoto-e-fotografie-aeree-storiche |
| TopoAlpin | Benchmark; mosaico di dati pubblici alpini, terreno 3D dichiarato a 5 m nella ricerca precedente; verificare versione e fonti | https://topoalpin.app/app/?lang=it ; https://topoalpin.app/de/lizenzen/ |
| Mapterhorn | DEM multiregionale normalizzato, tile Terrarium e dati scaricabili; verificare maxzoom, risoluzione effettiva e condizioni d'uso | https://mapterhorn.com/ ; https://mapterhorn.com/data-access/ ; https://tiles.mapterhorn.com/tilejson.json ; https://github.com/mapterhorn/mapterhorn |
| Sentinel-2 | Immagini RGB 10 m, archivio temporale gratuito; utile per neve, non per dettagli ravvicinati | https://browser.dataspace.copernicus.eu/ |
| Vantor (ex Maxar Intelligence) | WorldView fino a 30 cm nativi, HD 15 cm elaborati; archivio, tasking, prodotti 3D; licenze e minimi da verificare | https://vantor.com/ ; https://skyfi.com/ ; https://skywatch.com/ |
| Mapbox | SDK, satellite composito, Terrain-DEM; stagione non selezionabile nel basemap standard; non fonte primaria per questo progetto | https://docs.mapbox.com/mapbox-gl-js/example/add-terrain/ |
| Estensione alpina | Svizzera swissALTI3D/SWISSIMAGE; Austria BEV/Basemap.at; Francia IGN LiDAR HD/BD ORTHO; Baviera DGM1; Slovenia ARSO DMR1; Veneto geoportale | https://www.swisstopo.admin.ch/it ; https://basemap.at/ ; https://idt2.regione.veneto.it/ |
| Fallback | TINITALY 10 m; Copernicus DEM 30 m (modello di superficie) | https://tinitaly.pi.ingv.it/ ; https://dataspace.copernicus.eu/ |

## Strategia tecnica
- MVP web locale, TypeScript + Vite; proposta iniziale MapLibre GL JS per test rapido Mapterhorn (raster-dem, encoding terrarium; tileSize da verificare nel TileJSON). Confrontare CesiumJS per controllo di mesh e LOD; decisione definitiva dopo benchmark. Unreal Engine solo eventuale fase successiva.
- DTM e ortofoto indipendenti, catalogo sorgenti con licenza, attribuzione, data acquisizione, CRS, datum verticale, risoluzione, copertura, URL e stato verifica.
- Pipeline GDAL/QGIS/Python: mosaico, riproiezione, armonizzazione datum verticali, NoData, bordi, piramidi; COG per archivio, tile raster/mesh per rendering. Usare LOD, cache locale, SSD/NAS; non scaricare intera regione subito.
- Per Cesium valutare Quantized Mesh; per MapLibre verificare densita della mesh effettiva, non soltanto risoluzione del raster. Conservare DTM originale per analisi. Strapiombi e grotte richiedono mesh fotogrammetriche vere.
- Ortofoto pubbliche estive come primo layer; cercare date effettive dei voli per primavera/autunno/inverno. Sentinel-2 come layer stagionale reale separato a 10 m. Vantor, Airbus Pleiades Neo (30 cm), Planet SkySat (50 cm) solo dopo verifica archivio e preventivo per piccole aree. Prezzi precedenti indicativi Vantor 30 cm $19/km2, 50 cm $14/km2, HD $25/km2, non verificati in questa consegna: nessun acquisto autorizzato.
- Neve simulata eventuale, chiaramente etichettata e distinta dalle immagini reali; non adatta a valutare sicurezza/percorribilita.
- Tracce GPX, cime/rifugi/sentieri OSM, pendenza, esposizione, profili, illuminazione, volo libero e offline in fasi successive. Non presentare pendenze o immagini come strumenti affidabili di previsione valanghe.

## Roadmap e criteri di accettazione
Roadmap adottata il 2026-12-05: sei fasi. La zona iniziale (Sella/Sassolungo) è una proposta, non un vincolo; zone successive: Brenta, Pale di San Martino, Odle/Puez, Ortles-Cevedale, Marmolada.

### Fase 0 – Ricerca e progettazione — completata (preliminare)
Fonti dei dati, tecnologie, requisiti, documentazione iniziale (questo file, AGENTS.md).

### Fase 1 – Primo visualizzatore 3D — completata (v0.2.0)
Mapterhorn, ortofoto pubbliche, Sella e Sassolungo.
- [x] Endpoint Mapterhorn e ortofoto ufficiali verificati: HTTPS, CORS, CRS, licenze, zoom massimo, WMTS/WMS; esiti datati in SOURCES.md. Nessuna restrizione aggirata.
- [x] MVP locale: navigazione 3D, camera orbitale, terreno senza esagerazione, ortofoto e hillshade, selettore sorgenti, attribuzioni, messaggi d'errore, fallback dichiarato (Sentinel-2), nessuna chiave commerciale.
- [x] Verifica visiva automatica (`npm run smoke`) e misure in rendering software.
- [x] Interfaccia a schermo intero; controlli di rotazione, inclinazione, zoom ed esagerazione verticale; selettore fotografie per stagione e anno; risoluzione, provenienza e data al centro dello schermo.
- Rinviati (non bloccanti): frame rate su GPU reale dell'utente; versante veneto della Sella (solo Sentinel-2 10 m e DEM ≥ 10 m).

### Fase 2 – Ultra HD Terrain — in corso
Integrazione diretta dei DTM provinciali alla massima risoluzione nativa.
- [x] Copertura e accesso verificati: BZ via WCS (0,5 m solo fondovalle, 2,5 m ovunque, CC0); TN 0,5 m in fogli ASCII da 500 m (≈100 GB in tutto). Datum verticale TN coerente con Mapterhorn (+0,004 m, misurato).
- [x] DEM HD fuso in tempo reale per l'Alto Adige (0,5 → 2,5 m → Mapterhorn), senza download in blocco; dettaglio misurato.
- [x] Trentino 0,5 m, area di prova 2 × 2 km al Sass Pordoi (16 fogli, 121 MiB, download autorizzato 2026-12-06). Pipeline senza GDAL in TypeScript (`npm run tiles:tn`): mosaico ASCII → riproiezione EPSG:25832 → Web Mercator con reticolo proj4 → tessere Terrarium z18 bilineari → piramide z17–z12 per media 2×2 → PNG con NoData in alfa. Strato prioritario del DEM HD, servito in locale. CRS e datum confermati per misura; dettaglio ≈ 10× Mapterhorn (SOURCES.md).
- [ ] Estendere il Trentino oltre l'area di prova (Sella intera ≈ 25 × 25 km ≈ 2.500 fogli, ≈ 19 GB grezzi): richiede nuova autorizzazione; valutare formato d'archivio compatto (COG/PMTiles) e confine con l'Alto Adige.
- Decisione: niente GDAL per ora (non installato, non necessario per ASCII su griglia regolare); da rivalutare per COG/Quantized Mesh.
- Misurare risoluzione effettiva, LOD, frame rate e tempi di caricamento rispetto a Mapterhorn (5 m TN / 2,5 m BZ); confronto qualitativo con TopoAlpin.
- [~] MapLibre vs CesiumJS — valutazione (2026-12-06):
  - MapLibre disegna il terreno con una mesh fissa di 128 × 128 celle per tessera; con il DEM HD la geometria vicina ha celle di 3,3 m a zoom 16 e 0,8 m a zoom 18, quindi 2–7 volte più grossolana del DTM 0,5 m. Aumentare `meshSize` (interno) costa +40% per frame già a 255 e crea giunzioni; 512 corrompe la geometria.
  - CesiumJS usa mesh con errore geometrico adattivo per tessera e supporta 3D Tiles (mesh fotogrammetriche: l'unica vera soluzione per le pareti verticali). Può ricevere il nostro DEM fuso tramite `CustomHeightmapTerrainProvider`, senza server di terreno e senza Cesium ion.
  - [x] Prototipo CesiumJS (`cesium.html`, 2026-12-06): stesso DEM HD tramite `CustomHeightmapTerrainProvider` (WebMercator, heightmap 129 o 257 campioni con bordi condivisi), stesse ortofoto, nessun Cesium ion. Misure con `scripts/compare-renderers.mjs`, stesse 4 viste, Chromium + SwiftShader:

    | Vista | MapLibre centro / primo piano | Cesium 129 | Cesium 257 | Memoria JS ML / C129 / C257 |
    |---|---|---|---|---|
    | Sass Pordoi z16,6 | 1,64 / 1,64 m | 1,64 / 0,82 m | 0,82 / 0,82 m | 133 / 320 / 386 MB |
    | Selva z16,8 | 1,64 / 1,64 m | 1,64 / 0,82 m | 0,82 / 0,82 m | 103 / 272 / 352 MB |
    | Sassolungo z15 | 6,57 / 6,57 m | 3,29 / 3,29 m | 3,29 / 3,29 m | 127 / 322 / 391 MB |
    | Sella z12,6 | 52,6 / 26,3 m | 26,3 / 26,3 m | 26,3 / 13,2 m | 79 / 222 / 266 MB |

    Caricamento: Cesium 129 simile a MapLibre (7–14 s), Cesium 257 2–3× più lento (fino a 47 s). Frame/s in software non rappresentativi.
  - **Decisione (2026-12-08): alta qualità solo su richiesta.** Mesh 2× (tessere DEM dichiarate da metà dimensione) e dettaglio delle foto lontane (`setSourceTileLodParams(4, 4)`) costano circa 2,5× dati sul Sella; restano dietro il pulsante "Migliora la qualità" con conferma, non persistente. Mesh 4× misurata: 28 ms per fotogramma e poco guadagno. Lo stesso dettaglio sul terreno richiede di modificare MapLibre (il terreno ignora `calculateTileZoom` della sorgente): scartato.
  - **Decisione (2026-12-06): MapLibre resta il visualizzatore.** Con heightmap Cesium guadagna al più 2× di passo della mesh (solo in primo piano o in viste lontane) a 2,5–3× la memoria JS, e a vista d'occhio la differenza è minima (confermato dall'utente): il dettaglio percepito dipende dai dati (LiDAR 0,5 m) e dall'ortofoto, identici nei due renderer. Cesium sarà ripreso solo con mesh 3D fotogrammetriche (3D Tiles) per le pareti verticali. Il prototipo resta nel repository come banco di prova.
- Valutare ortofoto TN locali in COG, come soluzione definitiva al bianco di "nessun dato" del WMS PAT.

### Fase 3 – Multiseason
Fotografie reali di stagioni diverse, archivio temporale, Sentinel-2, valutazione Vantor.
- Catalogo stagionale con data effettiva, risoluzione e copertura; archivio storico ortofoto BZ (1982–2024) già esposto dal WMTS.
- Una scena Sentinel-2 estiva e una invernale, prive di nubi, sulla zona.
- Vantor / Pléiades Neo / SkySat: solo verifica d'archivio e preventivo per piccole aree; nessun acquisto senza autorizzazione esplicita.
- Eventuale neve simulata, chiaramente etichettata e distinta dalle immagini reali.

### Fase 4 – Strumenti per la montagna
GPX, pendenza, esposizione, profili altimetrici, cime, sentieri e rifugi (OSM). Sentieri: dal 2026-12-08 archivio proprio dall'estratto Geofabrik Nord-Est (numeri di tutti i percorsi, difficoltà CAI/SAC, ferrate), perché le tessere OpenFreeMap non hanno difficoltà né ferrate e portano pochi numeri; fuori dal Nord-Est restano quelle OpenFreeMap. Aggiornamento manuale. Da fare: modalità per sport (escursionismo, MTB, piste) con i percorsi già presenti nell'archivio. Pendenze e immagini non vanno presentate come strumenti affidabili di previsione valanghe.

### Fase 5 – Alpine Earth completo
Intero arco alpino (swissALTI3D/SWISSIMAGE, BEV, IGN, Baviera, Slovenia, Veneto), archivio locale su SSD/NAS, modalità offline, ottimizzazione grafica. Valutare Unreal Engine solo qui.

## Dimensionamento indicativo
DTM float32: area km2 * 0,004 / passo_m^2 GB. RGB 8 bit: area km2 * 0,003 / pixel_m^2 GB per stagione. Regione circa 13.600 km2: RGB a 20 cm circa 1,02 TB non compressi; a 10 cm 4,08 TB. Compressione, piramidi e temporanei modificano lo spazio reale. Non preacquistare storage prima di test.

## Stato al 2026-12-06 (v0.3.0)
- Fase 1, verifica endpoint: Mapterhorn, WMTS ortofoto BZ, WMS ortofoto TN 2015 ed EOxCloudless verificati (HTTPS, CORS, CRS, zoom, licenze) — dettagli in SOURCES.md.
- Fase 1, MVP implementato (MapLibre) e verificato visivamente con Chromium headless (rendering software): 4 viste della Sella, primo caricamento 4–8 s; FPS su GPU reale non ancora misurati. Vedi CHANGELOG 0.1.1.
- Il WMS PAT 2015 restituisce bianco di "nessun dato" alle basse risoluzioni e, fuori dal confine provinciale, anche a piena risoluzione (riempimento quasi-bianco piatto, misurato al Pordoi il 2026-12-06): mitigato con ordine dei layer e due filtri mirati (connesso al bordo per le panoramiche, piatto per la piena risoluzione); soluzione definitiva = ortofoto TN locali in COG nella pipeline propria.
- Fatto rilevante: Mapterhorn usa per la regione DTM a 5 m (TN) e 2,5 m (BZ), maxzoom effettivo z15. Per arrivare a 0,5-1 m serve una pipeline propria dai DTM provinciali originali (Fase 2).
- Decisione: MapLibre GL JS 6 (prototipo CesiumJS misurato, vedi Fase 2). Rilievo sempre in scala reale: rimosso il controllo di esagerazione verticale (richiesta dell'utente, 2026-12-06).
- Fase 2: DEM HD per l'Alto Adige operativo; nei fondovalle ~7× dettaglio rispetto a Mapterhorn, in montagna guadagno minimo (stessa fonte 2,5 m). Il vero salto in quota richiede il LiDAR PAT 0,5 m (Trentino) e, per le pareti, mesh fotogrammetriche.
- Fase 2: LiDAR PAT 0,5 m integrato sull'area di prova del Sass Pordoi (tessere locali); geometria vicina limitata dalla mesh MapLibre, quindi il prototipo CesiumJS è il passo successivo.
- Il WMS PAT non invia CORS: proxy locale Vite in sviluppo; per GitHub Pages un Cloudflare Worker ristretto (solo GetMap del layer 2015, origini ammesse, cache 7 giorni). Decisione 2026-12-06. Worker distribuito (account Cloudflare dell'utente, piano gratuito); sito pubblico https://marcorobol.github.io/AlpineEarth3D/ verificato con tutte le sorgenti.

- Immagini datate: Sentinel-2 L2A dal CDSE (account dell'utente, piano gratuito, client OAuth nei secret del Worker). Prima fonte reale invernale/primaverile, ma a 10 m. Decisione 2026-12-06; quota circa 200 viste nuove al mese, da monitorare.

- DSM Trentino sul sito pubblico: la PAT non ha servizi dal vivo per il DSM (ricontrollato 2026-12-06: WCS vuoto, WMS solo ombreggiature). Decisione 2026-12-06: tessere proprie in archivio PMTiles su Cloudflare R2 (account dell'utente, piano gratuito 10 GB), servite dal Worker su `/dem/<id>.pmtiles`. Nel piano gratuito sta il Trentino fino a z16 più la piena risoluzione (z18) su aree scelte. Zone pubblicate il 2026-12-06 (scelte dall'utente, download autorizzato): Sella-Pordoi-Canazei e Marmolada a z18, Catinaccio-Vajolet e Pale di San Martino a z17; 1,04 GB su R2. Nuove zone richiedono una nuova autorizzazione (~31 MB di ASC per km²). Limite: il Vajolet non ha LiDAR PAT. Tutto il Trentino a z16 (scelta dell'utente, 2026-12-06): 21 archivi `tn-dsm-z16-NN`, 5,8 GB, pubblicati il 2026-12-07; elenco e blocchi z12 in `src/config/tnDsmRegion.ts` (generato). R2 resta sotto i 10 GB gratuiti con ~3 GB di margine per altre zone.

- Ortofoto recenti fuori Alto Adige: AGEA nazionale (2023 TN/FVG, 2024 Veneto/Lombardia/Piemonte/VdA), 20 cm, CC BY 4.0, direttamente dal browser. Decisione 2026-12-06: chiude il "Veneto senza ortofoto" e copre tutte le regioni alpine italiane con una sola fonte. Limite: mesi di volo non dichiarati.
- Paesi confinanti: le immagini contano più del terreno (indicazione dell'utente, 2026-12-06). Ortofoto nazionali di Svizzera, Austria, Baviera e Francia dirette dal browser; terreno Mapterhorn invariato (già 0,5–1 m alla fonte all'estero, misurato). Veneto e Friuli restano a 10 m di terreno (TINITALY): DTM regionale Veneto 5 m solo come immagine WMS, da scaricare con autorizzazione. Slovenia rinviata (WMTS in EPSG:3794).
- "Satellite del giorno" esteso a tutte le Alpi (richiesta dell'utente, 2026-12-06) e poi a tutto il mondo (2026-12-07), consapevoli che la quota CDSE gratuita è la stessa: da monitorare sul conto CDSE.
- Etichetta del terreno dal dato reale (aree delle sorgenti Mapterhorn), non più da un riquadro (2026-12-06). "Alta definizione" resta: aggiunge il DTM 0,5 m dei fondovalle altoatesini (circa 7 volte il dettaglio fine, misurato); in montagna in Alto Adige e fuori coincide con Mapterhorn.
- Statistiche: solo Cloudflare Web Analytics aggregato (senza cookie). Decisione 2026-12-06: niente statistiche sui luoghi o sulle zone visualizzate (né via percorso `/luogo/…` né via Worker). Informativa in `privacy.html`, senza nome né email del gestore (contatto tramite issue GitHub).
- DTM Trentino 0,5 m nelle quattro zone DSM (autorizzato dall'utente il 2026-12-07): "Alta definizione" lì non coincide più con Mapterhorn 5 m. 788 MiB in più su R2. Il resto del Trentino resta Mapterhorn 5 m per il terreno nudo.
- Zone a 0,5 m ridotte al solo Sella-Pordoi-Canazei (decisione dell'utente, 2026-12-08: unica zona a z18, ~0,41 m per pixel), come confronto con il dato regionale z16: Marmolada, Catinaccio e Pale (DSM e DTM) tolti da app e Worker, da cancellare da R2 alla pubblicazione. In arrivo il DTM di tutto il Trentino a z16 per "Alta definizione"; fino ad allora, fuori dalle Pale, il terreno nudo resta Mapterhorn.
- Tutto il Trentino resta a z16 (~1,6 m per pixel) sia per il DSM sia per il DTM (decisione dell'utente, 2026-12-08), in formato compatto (quote a 10 cm + WebP senza perdita): misurati DSM 2,63 GB e DTM 1,91 GB; con il Sella e i sentieri ~5,4 GB su R2, nei 10 GB gratuiti. Scartato z17 (~0,83 m): ~15,7 GB stimati per DSM + DTM (SOURCES.md).
- Lyngen Alps (richiesta dell'utente, 2026-12-07): terreno Kartverket 0,5 m dal WCS, senza download né Worker. Norge i bilder è riservato agli enti di Norge digitalt; l'utente ha scelto Esri World Imagery con una propria chiave gratuita (secret `ESRI_API_KEY`). Dal 2026-12-07, su sua richiesta, Esri copre tutto il mondo da z12 sotto le ortofoto ufficiali; fuori dalla cache offline per contratto (solo 24 h).
- Fascia inferiore compatta (richiesta dell'utente, 2026-12-07): barra su una riga con dettagli al tocco, attribuzioni solo delle fonti nella vista con riga breve sempre visibile. Limite: il filtro usa i riquadri delle sorgenti, quindi basemap.at (riquadro che arriva a 46,35° N) compare anche in parte del Trentino dove non mostra nulla.
- Uso offline (richiesta dell'utente, 2026-12-07), anticipato dalla Fase 5. Fase A: app installabile e service worker proprio (nessuna libreria, regole testate in `src/sw/policy.ts`), che conserva 30 giorni ciò che la mappa ha già visto, perché la cache HTTP dei servizi dura da 1 ora (swisstopo) a 21 giorni (IGN) o manca (Bolzano). Tetto ~30.000 voci. Le copie restano nel browser: nessuna statistica sulle zone. Fase B: "Scarica questa zona" con stima e limite di velocità, escluso il "Satellite del giorno" (quota CDSE). Limite: il browser può cancellare la cache se manca spazio, salvo archiviazione persistente concessa. Fase B pubblicata il 2026-12-07: l'area è quella dall'alto (non il cono inclinato fino all'orizzonte, che sarebbe enorme); fonti senza riquadro di copertura (es. basemap.at) vengono chieste anche dove rispondono 404, che costa richieste ma non spazio.
- Strava personale (richiesta dell'utente, 2026-12-08), anticipato dalla Fase 4: le proprie attività sulla mappa 3D, tracce per sport e mappa di calore. Decisione: OAuth con il secret dell'app Strava solo nel Worker (`/strava/token`, `/strava/refresh`, `/strava/revoke`), attività lette dal browser direttamente da `www.strava.com/api/v3` (CORS `*`, misurato) e conservate solo nel `localStorage` (riscaricate dopo 48 ore, cancellate dopo 7 giorni: API Policy §6.2–6.3); nessun dato passa dal Worker. Tracce dalla `summary_polyline` dell'elenco (1 richiesta ogni 200 attività), non dai flussi GPS (1 richiesta per attività, con 100 letture ogni 15 minuti). Mappa di calore con linee semitrasparenti sovrapposte, perché lo strato `heatmap` di MapLibre 6.21 non si posa sul terreno. Limiti: dati visibili solo al proprietario (Agreement); livello Standard Strava al più 10 utenti; IPOTESI che una mappa di calore delle proprie attività non sia "competitiva" con Strava (SOURCES.md). Da fare a cura dell'utente: registrare l'app su strava.com/settings/api e impostare i due secret; non provato con un account reale.

- Attività da file invece dell'API Strava (scelta dell'utente, 2026-12-08): creare un'applicazione API Strava richiede ora un abbonamento a pagamento, quindi la sezione API resta nel codice ma nascosta finché il Worker non ha le credenziali. Al suo posto "Le mie attività" importa l'archivio che Strava manda gratis via email ("Scarica il tuo account") o singoli GPX/FIT/TCX di altri servizi. Decisioni: tutto nel browser e in un Web Worker, nessun invio; nessuna dipendenza nuova (lettore ZIP minimo + `DecompressionStream`, GPX/TCX con espressioni regolari, decodificatore FIT minimo: fflate o un SDK FIT sarebbero stati più codice da scaricare per quello che serve); tracce semplificate a 5 m (Douglas-Peucker) in IndexedDB, senza scadenza (file dell'utente: il limite di 7 giorni dell'API Policy non vale); strati e popup condivisi con l'API (`src/activities/`). Limiti: formato di `activities.csv` non documentato da Strava (intestazioni e unità da fonti di terzi, varianti italiane ipotetiche; se non riconosciute, dati ricavati dai file); dislivello e tempo in movimento ricavati dai file sono stime diverse da quelle di Strava; "View on Strava" usa l'Activity ID del CSV (che una segnalazione della comunità dice diverso dal numero nel nome del file); non provato con un archivio Strava reale né con file FIT di dispositivi reali (solo file generati secondo il protocollo).
- Cronologia dei luoghi nella ricerca (richiesta dell'utente, 2026-12-08): solo nel `localStorage` del browser, massimo 30 voci, la prima volta sono i luoghi del prototipo. Nessun invio a server, coerente con la scelta di non raccogliere statistiche sui luoghi. Nessun pulsante "Svuota cronologia": basta "×" per voce (lista corta); da rivalutare se serve. Aggiunto il luogo "Piccole Dolomiti".
- Posizioni condivise da altre app (richiesta dell'utente, 2026-12-08): l'app installata riceve condivisioni (manifest `share_target`) e link `geo:` (`protocol_handlers`). Decisione: azione sulla pagina principale `./` (già nella cache offline), lettore puro e testato, link brevi Google risolti dal Worker (`/link`, solo domini di link brevi, nessun contenuto inoltrato), ricerca per nome solo come ripiego dichiarato. Limiti (SOURCES.md, 2026-12-08): solo Android con Chrome; iOS/Safari e Firefox non supportano `share_target`; `protocol_handlers` solo su Chrome desktop, non su Android; il menu "Apri con" di Android per `maps.google.com` e `geo:` resta alle app native. Non misurato su un telefono reale: il testo che WhatsApp e Google Maps mettono nella condivisione è un'ipotesi da confermare.

## Questioni aperte
Copertura reale DTM trentino a 0,5 m e altoatesino ad alta risoluzione; date/risoluzioni ortofoto; endpoint ufficiali e licenze/cache; immagini invernali reali ad alta risoluzione (Sentinel-2 datato copre solo i 10 m); resa pareti verticali; hardware e sistema operativo dell'utente non ancora noti. Scaricata solo l'area di prova LiDAR PAT (2 × 2 km). Ancora aperti: estensione del LiDAR PAT (nuova autorizzazione); datum verticale al confine TN/BZ; ortofoto provinciali TN successive al 2015 (AGEA 2023 le sostituisce in parte); DTM Veneto per il versante sud/est della Sella; termini d'uso degli endpoint pubblici Mapterhorn ed EOX; licenza specifica del layer BZ 2023.
