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
1. Prototipo Sella/Sassolungo (zona transfrontaliera provinciale; verificare anche confine Veneto), poi Brenta, Pale di San Martino, Odle/Puez, Ortles-Cevedale, Marmolada. Zona iniziale proposta, non vincolo definitivo.
2. Verificare endpoint Mapterhorn e ortofoto ufficiali: HTTPS, CORS, CRS, licenze, zoom massimo, WMTS/WMS o download. Non aggirare restrizioni. Registrare risultati verificati con data e link in SOURCES.md.
3. Avviare MVP locale con navigazione 3D, camera orbitale, terreno senza esagerazione, layer fotografico e hillshade, selettore sorgenti, attribuzioni e messaggi chiari in caso di errore. Nessuna chiave commerciale richiesta per il primo test. Se ortofoto non disponibili, mostrare fallback dichiarato, non inventare immagini.
4. Confrontare qualitativamente TopoAlpin e misurare risoluzione effettiva, LOD, frame rate e tempi di caricamento. Testare una piccola area con DTM originale 0,5-2,5 m. Decidere MapLibre vs Cesium sulla base dei risultati.
5. Aggiungere catalogo stagionale con data effettiva, risoluzione e copertura; testare una scena Sentinel-2 estiva e una invernale prive di nubi sulla zona. Successivamente valutare dati commerciali mirati.
6. Estendere a tutta la regione e poi arco alpino, su richiesta. Aggiungere cache/offline, strumenti escursionistici e migliorie grafiche.

## Dimensionamento indicativo
DTM float32: area km2 * 0,004 / passo_m^2 GB. RGB 8 bit: area km2 * 0,003 / pixel_m^2 GB per stagione. Regione circa 13.600 km2: RGB a 20 cm circa 1,02 TB non compressi; a 10 cm 4,08 TB. Compressione, piramidi e temporanei modificano lo spazio reale. Non preacquistare storage prima di test.

## Stato al 2026-12-05 (v0.1.0)
- Roadmap punto 2 parzialmente svolto: Mapterhorn, WMTS ortofoto BZ, WMS ortofoto TN 2015 ed EOxCloudless verificati (HTTPS, CORS, CRS, zoom, licenze) — dettagli in SOURCES.md.
- Roadmap punto 3 implementato (MVP MapLibre) e verificato visivamente con Chromium headless (rendering software): 4 viste della Sella, primo caricamento 4–8 s; FPS su GPU reale non ancora misurati. Vedi CHANGELOG 0.1.1.
- Il WMS PAT 2015 restituisce bianco di "nessun dato" alle basse risoluzioni: mitigato con ordine dei layer e filtro mirato; soluzione definitiva = ortofoto TN locali in COG nella pipeline propria.
- Fatto rilevante: Mapterhorn usa per la regione DTM a 5 m (TN) e 2,5 m (BZ), maxzoom effettivo z15. Per arrivare a 0,5-1 m serve una pipeline propria dai DTM provinciali originali (punto 4).
- Decisione provvisoria: MapLibre GL JS 6 per l'MVP; confronto con CesiumJS rimandato al benchmark.
- Il WMS PAT non invia CORS: proxy locale Vite in sviluppo; per GitHub Pages un Cloudflare Worker ristretto (solo GetMap del layer 2015, origini ammesse, cache 7 giorni). Decisione 2026-12-06. Worker distribuito (account Cloudflare dell'utente, piano gratuito); sito pubblico https://marcorobol.github.io/AlpineEarth3D/ verificato con tutte le sorgenti.

## Questioni aperte
Copertura reale DTM trentino a 0,5 m e altoatesino ad alta risoluzione; date/risoluzioni ortofoto; endpoint ufficiali e licenze/cache; immagini invernali reali HD; resa pareti verticali; hardware e sistema operativo dell'utente non ancora noti. Nessun dataset scaricato. Ancora aperti: ortofoto TN successive al 2015; fonti Veneto per il versante sud/est della Sella; termini d'uso degli endpoint pubblici Mapterhorn ed EOX; licenza specifica del layer BZ 2023.
