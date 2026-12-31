# Fonti verificate

Scala di difficoltà sciistica: guida ufficiale Camptocamp, https://www.camptocamp.org/articles/107675/it/aiuto-guida-valutazione-delle-difficolta-in-sci-snowboard-ciaspole (verifica 2026-12-09: pagina raggiungibile; descrive le valutazioni per sci e snowboard). Il colore del bollino è una convenzione dell'app, non della fonte.

Legenda: **FATTO** = verificato con richiesta reale o documento ufficiale nella data indicata; **IPOTESI** = dichiarato da terzi o non ancora controllato. Nessun dataset è stato scaricato in blocco; solo singole tessere/finestre di prova (KB–MB) e documenti di capabilities/licenza. Le tessere usate dall'app sono richieste a richiesta durante la navigazione.

Punto di prova: Sella (46.5097 N, 11.7763 E); Canazei (46.4766 N, 11.7700 E); Arabba (46.497 N, 11.875 E, Veneto).

## Terreno — Mapterhorn (verificato 2026-12-05)

| Voce | Esito |
|---|---|
| TileJSON | FATTO: `https://tiles.mapterhorn.com/tilejson.json` → `encoding: terrarium`, `tileSize: 512`, WebP, `scheme: xyz`. Nessun `maxzoom` dichiarato nel TileJSON. |
| HTTPS / CORS | FATTO: HTTPS, `access-control-allow-origin: *`. |
| Zoom massimo sulla Sella | FATTO: z10–z15 → 200; z16, z17, z18 → 404. Il renderer usa quindi maxzoom 15 (sovra-zoom oltre). Passo griglia della tessera a z15/512 px a 46,5° N ≈ 1,64 m (calcolato, non risoluzione del dato). La pagina data-access cita archivi fino a z17: in questa zona non disponibile. |
| Zoom massimo variabile | FATTO (2026-12-06, in Chromium dall'app): a Riva del Garda z14 → 200, z15 → 404. Lo zoom massimo dipende dall'area, quindi il DEM HD risale alla tessera genitore (fino a 6 livelli) invece di trattare la tessera mancante come vuota. Prima della correzione la quota a terra a zoom 17 risultava 0 m invece di 65 m (lago). |
| Sorgenti per la regione | FATTO (da `https://download.mapterhorn.com/attribution.json`): `ittrentino` "LiDAR PAT 2014 integrato con voli 2018…", **5,0 m**, CC BY 2.5; `itbozen` "DGM 2,5m", **2,5 m**, CC0; `tinitaly` 10 m CC BY 4.0; `glo30` Copernicus 30 m. Veneto non presente come sorgente dedicata. |
| Copertura per fonte | FATTO (2026-12-06): la pagina https://mapterhorn.com/coverage usa le tessere vettoriali `https://single-archive-tiles.mapterhorn.com/coverage.json` (layer `coverage`, campo `source`, z0–14) e le risoluzioni di `https://download.mapterhorn.com/attribution.json` (151 fonti, ~95 KB); CORS `*` su entrambi. L'app li usa per il passo nella barra informativa. IPOTESI: dove le coperture si sovrappongono Mapterhorn usa la fonte più fine. Misurato nell'app: Canazei → `ittrentino` 5 m, Selva → `itbozen` 2,5 m, Arabba → `tinitaly` 10 m, Innsbruck → `at1` 1 m (tessera z15 da 512 px ≈ 1,6 m). |
| Conseguenza | FATTO: il DEM Mapterhorn **non** offre 0,5 m in Trentino-Alto Adige. Risoluzione effettiva nel renderer = min(dato sorgente, z15) → circa 5 m TN, 2,5 m BZ. IPOTESI: sul lato veneto (Arabba, Marmolada nord) fallback a TINITALY 10 m o GLO-30; non verificato tile per tile. |
| Termini d'uso endpoint pubblico | IPOTESI/aperto: nessun termine su limiti di traffico o cache trovato nelle pagine data-access/attribution. |

## Ortofoto Alto Adige — WMTS Provincia di Bolzano (verificato 2026-12-05)

| Voce | Esito |
|---|---|
| Capabilities | FATTO: `https://geoservices.buergernetz.bz.it/mapproxy/service?REQUEST=GetCapabilities&SERVICE=WMTS`. Layer `p_bz-Orthoimagery:Aerial-YYYY-*` per 1982-85 (BN), 1989-90, 1992-97, 1999, 2003, 2006, 2008, 2011, 2014, 2015, 2016-17 ghiacciai, 2017, 2020, 2023 (RGB, CIR, ghiacciai), 2024 Adige; più `gvcc-*` comunali 2000–2024. TileMatrixSet `EPSG_3857` (livelli 00–24), `EPSG_25832`, `CRS_84`. |
| Tessere REST | FATTO: `…/mapproxy/wmts/p_bz-Orthoimagery:Aerial-2023-RGB/EPSG_3857/{z}/{x}/{y}.png` → 200 a z9, z14, z16, z18, z19; accetta `9` e `09`. Tessera z18 sulla Sella ispezionata: immagine reale di roccia e prati. Restituisce JPEG all'interno, PNG trasparente (334 byte) fuori copertura (Canazei, Arabba). |
| CORS | FATTO: rispecchia l'Origin (`http://localhost:5173`; il 2026-12-06 anche `https://marcorobol.github.io`, 70 tessere 200 dal sito pubblicato). |
| Risoluzione 2023 | FATTO (titolo WMS): "Orthofoto 2023, Auflösung 20cm". Non misurata. |
| Date di volo | IPOTESI: metadati INSPIRE citati da ricerca web (creazione 2023-09-15); `inspire-geoportal.ec.europa.eu` non raggiungibile (DNS) da questa macchina. |
| Licenza | FATTO parziale: `https://natur-raum.provinz.bz.it/de/geodienste-nutzen` dice che, salvo diversa indicazione, i dati sono CC0 e i geoservizi sono liberi e gratuiti. WMS: `Fees none`, `AccessConstraints none`. Licenza del singolo layer 2023 non confermata (un thread OSM cita CC BY 4.0: IPOTESI). Si attribuisce comunque la fonte. |
| 2020 | Layer presente; tessere non ispezionate. |

## Ortofoto Trentino 2015 — WMS PAT (verificato 2026-12-05)

| Voce | Esito |
|---|---|
| Endpoint | FATTO: `https://siat.provincia.tn.it/geoserver/stem/ecw-rgb-2015/wms`, layer `ecw-rgb-2015`, CRS dichiarati per il layer EPSG:25832 e CRS:84; GeoServer accetta comunque EPSG:3857 (GetMap su Canazei → immagine reale). |
| CORS | FATTO: **assente**. Le immagini non sono utilizzabili come texture WebGL direttamente dal browser → proxy locale Vite `/proxy/pat-wms` (dev/preview) oppure Cloudflare Worker `worker/patProxy.ts` (build statiche; distribuito e verificato il 2026-12-06 da https://marcorobol.github.io: 200 `image/png`, CORS presente). Il servizio è pubblico (`Fees: NONE`, `AccessConstraints: NONE`); il proxy non aggira autenticazioni. |
| Fuori copertura | FATTO: PNG `TRANSPARENT=true` → trasparente **solo** fuori dal rettangolo del file sorgente (Arabba) e, dentro il rettangolo, solo alle risoluzioni piene. Misura 2026-12-05 su Val Gardena (BZ, dentro il rettangolo): tessera 1,2 km × 256 px → 0 pixel bianchi; 2,4 km → 310 bianchi; 4,8 km → 12.196 bianchi + 4.249 quasi-bianchi. Le panoramiche codificano il "nessun dato" come bianco opaco. Mitigazione: BZ disegnato sopra TN e filtro dei quasi-bianchi connessi al bordo per tessere ≥ 2 km (`src/lib/nodataMask.ts`). Nelle tessere TN reali ci sono pixel bianchi puri (es. Canazei: 286 su 65.536, tetti), quindi un filtro globale del bianco non è accettabile. Tessere PNG ~190 KB/256 px in area urbana. FATTO (misura 2026-12-06, Pordoi, confine TN/BZ/BL): **anche a piena risoluzione** (z15–z18) fuori dal confine provinciale il PNG è un quasi-bianco piatto e opaco, non trasparente: tessera z16 media 251,8, dev. std. 0,57, 33 colori; z17 dev. std. 0,26, 9 colori; colore più frequente 252,252,251. Il riempimento ha gradienti lenti fino a 247 nel blu. Mitigazione: per tessere < 2 km `maskFlatNearWhite` (regioni ≥ 246 per canale, connesse al bordo, salti ≤ 3 tra pixel adiacenti, ≥ 512 px). Prova su tessere reali 256 px: Pordoi z16–z18 tolto al 100%; Marmolada, Pale, Adamello z17–z18 0 px tolti; Canazei 0 px. Con soglia 240 si perdevano ~3.900 px di calcare sulle Pale a z17; con area minima 256 una macchia di neve di ~260 px sulla Marmolada a z18. IPOTESI: il confine del riempimento coincide con il limite provinciale (coerente con la forma, non verificato con il poligono ufficiale). |
| WMTS | FATTO: `…/geoserver/gwc/service/wmts?REQUEST=GetCapabilities` → 400. Nessun WMTS trovato. |
| Copertura / date / risoluzione | FATTO (pagina ufficiale `https://www.provincia.tn.it/en/News/Insights/Digital-orthophotos-2015`): RGBI 0,2 m, voli 2014-2015-2016, prevalente 2015, ETRF2000 (EPSG:6707). |
| Licenza | FATTO (`https://pctrento.it/PORTALE/OFD2015/licenza_ofd_2015.pdf`): CC BY 2.5 Italia. Attribuzione: "Ufficio Sistemi Informativi – Servizio Geologico (Provincia Autonoma di Trento)", banca dati "Ortofoto Digitale 2015 - PAT". |
| Ortofoto TN più recenti | Aperto: nessun servizio successivo al 2015 individuato in questa consegna. |

## Fallback immagini — EOxCloudless Sentinel-2 (verificato 2026-12-05)

| Voce | Esito |
|---|---|
| Endpoint | FATTO: `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg` → 200 JPEG, CORS presente. Disponibili annate 2017–2025. |
| Licenza | FATTO (`https://cloudless.eox.at/documentation/license`): CC BY-NC-SA 4.0 per uso non commerciale (uso personale incluso). Attribuzione: "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data <anno>)". |
| Natura del dato | Mosaico annuale senza nubi, 10 m, **non** immagine di una data precisa: non adatto come layer stagionale. Termini specifici dell'endpoint WMTS non trovati (IPOTESI: tollerato per uso personale). |

## DTM Alto Adige — WCS Provincia di Bolzano (verificato 2026-12-05/06)

| Voce | Esito |
|---|---|
| Endpoint | FATTO: `https://geoservices9.civis.bz.it/geoserver/ows` (WCS 2.0.1). 48 coperture, tra cui `p_bz-Elevation__DigitalTerrainModel-0.5m`, `…-2.5m`, `…-EtschAdige-0.2m-2024`, DSM 0,5/2,5 m, DSM ghiacciai 0,5 m 2016-17 e 2023, pendenza/esposizione 2,5 m. Formati: GeoTIFF, PNG, JPEG, GML, testo. |
| CORS | FATTO: rispecchia l'Origin; utilizzabile direttamente dal browser. |
| Griglie | FATTO (DescribeCoverage): 0,5 m → 295.936 × 189.440 px, 2,5 m → 65.281 × 40.321 px, EPSG:25832. |
| Copertura 0,5 m | FATTO: solo fondovalle/insediamenti. Finestra 300 m: Selva valida; Sassolungo, Sella, Piz Boè, Passo Gardena tutti NoData. Coerente con il metadato ("aree insediative"). |
| Copertura 2,5 m | FATTO: tutta la provincia; fuori provincia restituisce GeoTIFF di NoData (Canazei), non un errore. |
| Pendenza ufficiale | FATTO (2026-12-08): `p_bz-Elevation__DigitalTerrainModel-2.5m-Slope` (e `…-Exposition`), griglia 2,5 m EPSG:25832, NoData −9999, stessa GetCoverage. Il DescribeCoverage non dichiara l'unità (`GRAY_INDEX`); nella finestra di prova i valori vanno da 0,28 a 2305 con mediana 98,1: non sono gradi. IPOTESI: sono percentuali (salita/corsa × 100); la conversione in gradi è stata usata nel confronto sotto. L'app non la usa: serve da riferimento per le pendenze calcolate. |
| Pendenze calcolate (controllo esterno) | FATTO (2026-12-08): finestra E 708991–710191, N 5155853–5157053 (Sassolungo, 1,2 km, 480 × 480 px) confrontata con le pendenze che l'app calcola dallo stesso DTM 2,5 m. Come a schermo a z15 (3,3 m per pixel, finestra di circa 10 m), sulla parte dentro una tessera z15 (circa 0,62 km di lato), 35.640 punti: scarto medio −0,15°, errore assoluto medio 1,31°, RMS 2,25°, 95° percentile 3,8°, correlazione 0,994. A z14 (6,6 m, senza lisciatura), 8.907 punti: −0,44°, 2,36°, 3,54°, 7,0°, 0,985. Pixel per pixel a 2,5 m senza lisciatura, su tutta la finestra, 211.903 punti: −1,67°, 9,94°, 14,45°, 32,2°, 0,80. IPOTESI: la carta ufficiale è più liscia di una pendenza per differenze finite a 2,5 m (senza lisciatura l'errore medio sale da 1,3° a 9,9°), quindi è calcolata su un intorno più largo o su un DTM lisciato; il metodo non è dichiarato. Limiti: una sola finestra, in Alto Adige; Trentino (Mapterhorn 5 m, LiDAR PAT 0,5 m) e Norvegia non confrontati. |
| Accuratezza (controllo esterno) | FATTO: finestra E 716948–717048, N 5154385–5154485 (Piz Boè calcolato con proj4) → pixel più alto 3151,1 m, quota nominale 3152 m, a ~50 m dal punto calcolato. |
| Richieste in EPSG:3857 | FATTO: `subsettingCrs/outputCrs=3857` produce bordi NoData (riproiezione ruotata) e bbox spostato. Si richiede quindi la finestra nativa 25832 con margine e si ricampiona nel browser. |
| Ridimensionamento | FATTO: `scaleSize` vuole gli assi di griglia `i(…),j(…)`; con `E/N` → 404 "Scale Axis Undefined". Senza `interpolation` GeoServer usa il più vicino → aliasing a strisce nell'ombreggiatura (assente nell'ombreggiatura ufficiale 0,5 m). Con `interpolation=…/OGC/1/linear` la rugosità media cala del 43% (0,498 → 0,286); `average` non supportato (404). |
| Compressione | FATTO: `geotiff:compression=Deflate` accettato (finestra 520×520 float32: 4,2 MB → 0,65 MB); `LZW` → 404. |
| Licenza | FATTO (portale open data): CC0 1.0, Provincia autonoma di Bolzano. Creazione 2013-11-30. |
| Prestazioni osservate | Risposte 0,3–1 s; tempo medio per tessera HD fusa 0,9–1,7 s (rete inclusa, Chromium headless). |

### Confronto DTM 0,5 m / 2,5 m / Mapterhorn (2026-12-06, stessa tessera)

| Area (tessera) | Curvatura media (dettaglio fine) 0,5 / 2,5 / Mapterhorn | RMS 0,5 vs Mapterhorn | RMS 2,5 vs Mapterhorn |
|---|---|---|---|
| Selva fondovalle (z18) | 0,048 / 0,0065 / 0,0062 | 0,57 m (max 2,5) | 0,04 m |
| Selva pendii (z17) | 0,142 / 0,023 / 0,021 | 0,65 m (max 3,6) | 0,03 m |
| Sassolungo (z16) | — / 0,49 / 0,43 | — | 0,19 m (max 6) |
| Piz Boè (z16, 55% in BZ) | — / 0,22 / 0,14 | — | 1,5 m (max 13) |

Lettura: nei fondovalle altoatesini il DTM 0,5 m porta circa 7 volte più dettaglio; il DTM 2,5 m coincide con quello già usato da Mapterhorn (differenze di pochi cm in valle), quindi in montagna il guadagno è piccolo. Scostamento medio 0,5 m − 2,5 m: +0,33 m (epoche di rilievo diverse, IPOTESI).

## DSM Alto Adige — superficie con edifici e alberi (verificato 2026-12-06)

| Voce | Esito |
|---|---|
| Coperture | FATTO (GetCapabilities del WCS `geoservices9.civis.bz.it`): `p_bz-Elevation__DigitalElevationModel-0.5m` e `…-2.5m`, titolo "Modello Digitale della Superficie (DSM)" in m s.l.m. DescribeCoverage 0,5 m: EPSG:25832, NoData −9999. |
| Licenza | FATTO (API del portale data.civis.bz.it): dataset `modello-digitale-della-superficie-dsm-05m` e `…-25m`, CC0. |
| Copertura 0,5 m | IPOTESI: come il DTM 0,5 m, solo fondovalle e centri abitati; dove manca si usa il DSM 2,5 m. Fuori dall'Alto Adige non c'è DSM e si ricade sul terreno nudo. |
| DSM − DTM (misurato in Chromium dall'app, tessera z17 al centro, 129 × 129 campioni) | Selva di Val Gardena: mediana +0,5 m, 90° percentile +10,5 m, massimo +22,3 m; 37% dei campioni oltre +2 m. Ortisei: mediana +2,7 m, 90° percentile +15,5 m, massimo +42,0 m (campanile); 53% oltre +2 m. Tessera di 129² campioni in 0,2–0,4 s. |
| Resa | FATTO (screenshot a zoom 16,8): edifici, campanili e boschi in rilievo. Limiti: le pareti sono stirate (ortofoto 2D), gli edifici hanno spigoli arrotondati e l'ortofoto non è "true ortho", quindi alcuni tetti non coincidono con il loro volume. Quote e pendenze includono gli alberi. |

## DSM Trentino — LiDAR PAT 2014/2018 (verificato 2026-12-06; area di prova Canazei scaricata)

| Voce | Esito |
|---|---|
| Distribuzione | FATTO: stessi fogli ASCII 500 × 500 m del DTM, in due varianti: `stemdata/2014_lidar_dsmfirst_asc/5hEEEENNNNN_DSMFirst.asc` (primo ritorno: chiome e tetti) e `stemdata/2014_lidar_dsmlast_asc/5hEEEENNNNN_DSMLast.asc` (ultimo ritorno: edifici, vegetazione in parte attraversata). Foglio 5h714551520: HTTP 200, 8.001.106 byte per entrambe le varianti, uguale al DTM. Il percorso `2014_lidar_dsm_asc` dà 404. |
| Servizi | FATTO: nessun WCS/WMTS per il DSM; esistono solo ombreggiature pronte (`2014_lidar_dsmfirst_hs135_tif`, `…dsmlast_hs135_tif`). Come per il DTM serve la conversione in tessere locali. Ricontrollato 2026-12-07: WCS 2.0.1 `https://siat.provincia.tn.it/geoserver/ows` risponde con `<wcs:Contents/>` vuoto; WMTS "No service"; nel WMS i layer DSM (`stem:2014_agg_2018_dsmf_135_10`, `…dsml_…`, `stem:dsm_135_wg`, …) sono ombreggiature o quadri d'unione (`inq…`); il record RNDT elenca solo `stemdata/2014_lidar_dsmfirst_asc` e `…_xyz`. Il WMS PCN (MASE) `LIDAR_TRENTO` ha DSM 1 m solo sui corridoi fluviali (da risultato di ricerca, non provato). Decisione: tessere proprie in PMTiles su storage statico (Cloudflare R2), vedi PROJECT.md. |
| Licenza | FATTO: record RNDT `p_TN:9bb00ab2-8c9e-4afd-aac4-8b6caef3edc9` "LiDAR DSM First – Modello Digitale della Superficie First Pulse – PAT 2014 / 2018", CC BY 4.0, passo 0,5 m, primo ritorno, rilievo 2013–2015 aggiornato con voli 2018. https://geodati.gov.it/geoportal-catalog/rest/metadata/item/p_TN:9bb00ab2-8c9e-4afd-aac4-8b6caef3edc9/html |
| Area di prova | FATTO: scaricati con autorizzazione 16 fogli DSM First attorno a Canazei (E 711500–713500, N 5149500–5151500; 123 MB, fuori da Git) in `data/raw/tn-lidar-2014-dsmfirst-05/`. Mosaico 4000 × 4000 a 0,5 m, valido 100%, quote 1417,6–2104,3 m. Tessere `data/tiles/tn-dsm-05/` z12–z18 (585 tessere, 56 MB) in 6,3 s. |
| DSM − terreno HD (misurato in Chromium dall'app, tessera z17 al centro di Canazei) | Mediana +0,4 m, 90° percentile +12,7 m, massimo +25,8 m; 37% dei campioni oltre +2 m. Qui il terreno HD è Mapterhorn 5 m (il DTM 0,5 m locale copre solo il Pordoi), quindi lo scarto include anche la differenza di risoluzione. |
| Limiti | Al bordo dell'area di prova il DSM 0,5 m passa al terreno nudo Mapterhorn 5 m: si vede un gradino dove il bordo taglia edifici o bosco. DSM Last non scaricato. |

## Cloudflare R2 — archivi DEM (verificato 2026-12-06)

| Voce | Esito |
|---|---|
| Piano gratuito | FATTO (https://developers.cloudflare.com/r2/pricing/): 10 GB-mese di spazio, 1 milione di operazioni di classe A e 10 milioni di classe B al mese, uscita dati gratuita; solo classe Standard. `GetObject` e `HeadObject` sono di classe B. |
| Limiti | FATTO (https://developers.cloudflare.com/r2/reference/limits/, …/objects/upload-objects/): oggetto fino a 5 TiB, caricamento singolo fino a 5 GiB; wrangler carica al più 315 MB per file. |
| Consumo | FATTO (codice): ogni tessera letta costa 2 operazioni di classe B (`head` + `get` a intervallo); il lettore PMTiles chiede prima 16 KiB di intestazione e directory. IPOTESI: 10 milioni di letture al mese bastano per l'uso personale (una vista a Canazei = 48 richieste). |
| Zone pubblicate | FATTO (2026-12-06, download autorizzato dall'utente): 583 fogli DSM First, 4,2 GB di ASC, in ~2 minuti (3 richieste alla volta). Sella-Pordoi-Canazei 119/130 fogli, Marmolada 121/140, Catinaccio-Vajolet 137/240, Pale di San Martino 206/342: i mancanti rispondono 404 (fuori provincia o fuori copertura). Archivi: Sella z18 = 381 MB in un solo file, oltre il limite di wrangler → due parti da 259 e 144 MiB; Marmolada 206 + 106 MiB; Catinaccio z17 104 MiB; Pale z17 146 MiB. Totale 1,04 GB nel bucket. Quote massime misurate: Marmolada 3.344,4 m (Punta Penia 3.343 m), Pale 3.193,3 m (Cima della Vezzana 3.192 m). Filtri PNG adattivi provati: −2% soltanto, non adottati. |
| Vuoto Vajolet | FATTO: i fogli attorno alle Torri e al Rifugio Vajolet (es. `5h701051485`, `5h702051480`) rispondono 404 sia per il DSM First sia per il DTM 2014, anche se l'area è in Trentino. Il DSM Alto Adige 0,5 m (WCS) non ha dati lì; il 2,5 m sì, e l'app lo usa. IPOTESI: area esclusa dal rilievo PAT 2014/2018; non verificato sul quadro d'unione ufficiale. |
| Trentino z16 | FATTO (2026-12-07, download autorizzato dall'utente): 25.201 fogli dell'indice DSM First, 193,5 GB di ASC in 105 min (4 richieste alla volta). 191 blocchi z12 con dati, 5,38 GiB di tessere z12–z16 (la stima era ~6 GB), 21 archivi da 28–289 MiB. Spazio R2 usato: ~6,8 GB (zone 1,0 GB + regione 5,8 GB); il vecchio `tn-dsm-05.pmtiles` (area di prova) cancellato il 2026-12-07. Caricamento con wrangler di tutti i 21 archivi riuscito; `tn-dsm-z16-05` e `-21` riletti da R2 identici alla copia locale. |
| Dimensioni | FATTO (misura su Canazei, 4 km²): 585 tessere z12–z18, 53,9 MiB come cartella e come archivio. STIMA per il Trentino (~6.200 km²): ~85 GB fino a z18, ~23 GB fino a z17, ~6 GB fino a z16: nel piano gratuito sta il Trentino fino a z16 più la piena risoluzione su aree scelte. |

## DTM Trentino — LiDAR PAT 2014/2018 (verificato 2026-12-06; area di prova scaricata)

| Voce | Esito |
|---|---|
| Distribuzione | FATTO: fogli ASCII Grid da 500 × 500 m, `https://siatservices.provincia.tn.it/stemdata/2014_lidar_dtm_asc/5hEEEENNNNN_DTM.asc` (E, N in centinaia di metri, EPSG:25832). Indice: ~12.600 fogli, ~8 MB ciascuno (≈100 GB in totale). |
| Area di prova | FATTO (download autorizzato dall'utente, 2026-12-06): 16 fogli `5h7145…7160` × `51520…51535`, E 714500–716500, N 5152000–5154000, 121 MiB in `data/raw/tn-lidar-2014-dtm-05/` (fuori da Git). |
| Formato | FATTO: ESRI ASCII, 1000 × 1000 celle, `XLLCENTER/YLLCENTER` (centri cella), `CELLSIZE 0.5`, `NODATA_VALUE -9999`. Mosaico 4000 × 4000: 97,0% celle valide, quote 1893,3–2948,6 m. Il CRS non è scritto nel file. |
| Servizi | FATTO: nessun WCS con coperture DTM trovato sul GeoServer PAT (Contents vuoti); i layer WMS `2014_agg_2018_dtm_135/315` sono ombreggiature, non quote. |
| Altri dati | FATTO: `https://siatservices.provincia.tn.it/idt/raster/` espone LiDAR 2009 DTM 1 m/2 m (GeoTIFF ~16 MB/foglio) e ortofoto 2015 in ECW per foglio. |
| Risoluzione e licenza | FATTO (metadato ufficiale PAT, `https://siatservices.provincia.tn.it/geonetwork/srv/api/records/p_TN:79c6cdf0-c73a-46ba-870c-704bf4e27ac3/formatters/xml`): griglia 0,5 m interpolata dai punti al suolo; CC BY 4.0; attribuzione "Provincia Autonoma di Trento - Servizio Geologico"; ETRF2000 (epoca 2008.0) di ETRS89; quote ortometriche sul geoide ITALGEO 2005; voli 2013–2015 e 2018 (integrazioni). |
| CRS orizzontale | FATTO (misurato 2026-12-06, `scripts/measure-dem.mjs`): EPSG:25832 confermato. Contro Mapterhorn (5 m in Trentino, stesso rilievo) a z16 (pixel 1,64 m, 10 tessere) lo scarto minimo è a spostamento 0,0 (dev. std 1,91 m); ±1 pixel → ≥ 2,55 m. |
| Datum verticale | FATTO (misurato): scarto medio TN 0,5 m − Mapterhorn = +0,004 m, RMS 1,92 m (dettaglio assente nel 5 m). Confine con il DTM Alto Adige non ancora misurato (l'area di prova non lo tocca). |
| Dettaglio | FATTO (misurato): rugosità (RMS delle differenze seconde) a z18 su 57 tessere: 0,470 m con TN 0,5 m contro 0,046 m con Mapterhorn ricampionato, ≈ 10×. In vista 3D compaiono massi e gradini di roccia sul ghiaione del Sass Pordoi assenti con Mapterhorn. |
| Zone pubblicate | FATTO (2026-12-07, download autorizzato dall'utente): DTM delle quattro zone DSM, 583 fogli (stessi presenti/mancanti del DSM: Sella 119/130, Marmolada 121/140, Catinaccio 137/240, Pale 206/342), 4.296 MiB di ASC in ~90 s. Archivi su R2: Sella 188 + 117 MiB e Marmolada 183 + 100 MiB a z18, Catinaccio 80 MiB e Pale 121 MiB a z17; 788 MiB in tutto (il DSM delle stesse zone pesa 1,04 GB: il terreno nudo si comprime meglio). Spazio R2 dopo il caricamento: IPOTESI ~7,6 GB su 10 (somma delle misure locali, non letta dal pannello Cloudflare). |
| Tessere | FATTO: `npm run tiles:tn` → `data/tiles/tn-dtm-05/` (z12–z18, 556 PNG Terrarium 256 px, 41 MB, 8 s). NoData = alfa 0. Servite in locale da Vite su `/local-dem`; il visualizzatore le usa come strato prioritario del DEM HD solo se presenti. |

## Archivio ortofoto Alto Adige (verificato 2026-12-06)

Dai titoli/abstract WMS (`https://geoservices.buergernetz.bz.it/mapproxy/ows`): 2014 parte meridionale, voli luglio e settembre 2014 + correzioni ottobre, 20 cm; 2015 parte settentrionale, agosto–settembre 2015 + ottobre, 20 cm; 2017 parte meridionale, luglio–ottobre 2017, 20 cm; AGEA 2008/2011/2014 50 cm, CC BY 4.0; 2006 50 cm; 1999 1 m; 1982–85 1 m b/n; 2020 e 2023 20 cm senza mesi indicati; 2024 Adige 4 cm. Tessere z15 sulla Sella: dati presenti per 2023, 2020, 2015, AGEA 2014/2011/2008, 2006, 1999, 1982–85; **vuote** per 2017, 2014 (provinciale) e 1989–90 (fuori dalla loro parte di territorio).

## Renderer — densità della mesh MapLibre (misurato 2026-12-06)

| Voce | Esito |
|---|---|
| Mesh | FATTO (sorgente MapLibre 6.21): 128 × 128 celle per tessera di terreno; tessera di terreno = 2 × tileSize della sorgente DEM. Con DEM HD 256 px: cella ≈ 3,3 m a zoom mappa 16, 1,6 m a 17, 0,8 m a 18, 0,4 m a 19. Con Mapterhorn 512 px le celle sono doppie. |
| Conseguenza | La geometria 3D vicina è 2–7 volte più grossolana del DEM 0,5 m salvo zoom molto ravvicinati; l'ombreggiatura (texture) mostra invece il dettaglio pieno. |
| `terrain.meshSize` | FATTO: 255 → 22 ms/frame invece di 16 (SwiftShader) e giunzioni visibili; 512 → geometria corrotta (oltre il limite degli indici a 16 bit). Parametro interno: non usato. |

## DSM Trentino z16 — formati più compatti (misurato 2026-12-08)

| Voce | Esito |
|---|---|
| Dimensione per livello | FATTO (tessere locali `data/tiles/tn-dsm-region`): z16 35.075 tessere 4,27 GB (75%), z15 1,12 GB, z14 0,29 GB, z13 0,08 GB, z12 0,02 GB. |
| Formati | FATTO (400 tessere z16 a caso, Pillow 13): PNG attuale 50,0 MB = 100%; WebP senza perdita 69,8%; quote arrotondate a 10 cm + PNG ottimizzato 64,7%; 10 cm + WebP senza perdita 44,5%. Errore massimo dell'arrotondamento 0,051 m. Il PNG a 10 cm è anche ri-ottimizzato: parte del guadagno può venire dall'ottimizzazione, non misurata a parte. |
| IPOTESI | z12–z15 con lo stesso rapporto: 5,4 GB → ~2,4 GB. Arrotondare a 10 cm sta sotto l'accuratezza verticale del LiDAR (non verificata qui per il DSM PAT). |
| Tutto il Trentino a z17 (~0,83 m) | FATTO sulle Pale (2026-12-08): PNG z17/z16 = 3,74× per il DSM (111,8/29,9 MB), 3,61× per il DTM (91,5/25,3 MB); 10 cm + WebP senza perdita su 300 tessere z17 a caso: DSM 42,6%, DTM 34,5% del PNG. IPOTESI (rapporti delle Pale applicati ai totali regionali; le Pale sono roccia, il resto ha più bosco e abitati): DSM z12–17 ≈ 9,4 GB (z17 ≈ 4,27 GB × 3,74 × 0,426 = 6,8 GB, z12–16 ≈ 5,78 GB × 0,445 = 2,6 GB), DTM z12–17 ≈ 6,3 GB (z17 ≈ 3,59 × 3,61 × 0,345 = 4,5 GB, z12–16 ≈ 1,8 GB). Insieme ≈ 15,7 GB, oltre i 10 GB gratuiti di R2. |
| Formato compatto, tutta la provincia z12–z16 | FATTO (2026-12-08): DSM 47.330 tessere 5,78 GB PNG → 2,63 GB WebP (45,4%); DTM 47.369 tessere 4,90 GB → 1,91 GB (39,0%). Errore massimo 0,051 m (10 cm più la quantizzazione Terrarium). Decodifica WebP in Chromium identica a Pillow (0 su 262.144 valori). DTM: 191 blocchi, 194 GB scaricati in 76 min dal servizio PAT `2014_lidar_dtm_asc`. |
 (misurato 2026-12-06)

| Voce | Esito |
|---|---|
| Pacchetto | FATTO: `cesium` 1.148.1, Apache-2.0, ~120 MB in node_modules; file statici (worker, cielo, CSS) ~8 MB serviti da `/cesium/`. Token ion vuoto, nessuno strato predefinito: 0 richieste a servizi Cesium. |
| Terreno | FATTO: `CustomHeightmapTerrainProvider` non permette di dichiarare l'ultimo livello (restituire `undefined` = "riprova"): ridefinito `requestTileGeometry` con `childTileMask 0` a z19. Heightmap 257×257 supportati (indici a 32 bit). |
| Passo mesh | FATTO: vedi tabella in PROJECT.md (Fase 2). Cesium 129 = MapLibre al centro, 2× in primo piano; Cesium 257 = 2× ovunque; memoria JS 2,5–3×. |
| Ortofoto PAT | FATTO: le panoramiche col bianco di "nessun dato" sono evitate mostrando il layer solo su tessere di terreno ≥ livello 14 (`minimumTerrainLevel`). |

## Sentinel-2 L2A datato — Copernicus Data Space Ecosystem (verificato 2026-12-06)

| Voce | Esito |
|---|---|
| Pagina EUSPA | FATTO: https://eu-space.europa.eu/earth-observation è istituzionale (Copernicus, EOGS), senza dati né API. L'accesso ai dati è il CDSE. |
| Catalogo STAC | FATTO: `POST https://catalogue.dataspace.copernicus.eu/stac/search`, collezione `sentinel-2-l2a`, nessuna credenziale, CORS `*` (anche preflight POST). Sulla Sella (11,8063 E, 46,5085 N): 27 giorni con passaggi in 90 giorni (circa uno ogni 2–3 giorni), granuli T32TPS/T32TQS. `eo:cloud_cover` è per granulo (110 km), non locale. |
| Process API | FATTO: `POST https://sh.dataspace.copernicus.eu/api/v1/process` con token OAuth `client_credentials` da `https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token`. Bbox in `http://www.opengis.net/def/crs/EPSG/0/3857` accettato; tessera z13 della Sella del 2026-12-05 → 200, PNG 256×256 RGBA, 1,4 s. Client OAuth di tipo non-SPA (il secret resta nel Worker). |
| Quota gratuita | FATTO (documentazione Quotas, lettura parziale): 10.000 richieste e 10.000 PU al mese, 300 al minuto. PU di una tessera 256×256 a 3 bande: 0,25 (IPOTESI dalla formula; non misurato sul conto). Misura 2026-12-06: 51 tessere alla vista Sella z12,6, 46 a Marmolada z13 → circa 200 viste nuove al mese; le tessere già servite escono dalla cache di bordo (`X-Cache: HIT` verificato in anteprima `wrangler dev --remote`) e del browser. |
| Errori | FATTO: 2 risposte 5xx momentanee su 97 tessere; riprovate → 200. Il Worker riprova una volta. |
| Resa | DECISIONE: curva a radice quadrata (non il guadagno lineare 2,5 degli esempi CDSE) per non saturare la neve; verificata visivamente su Sella e Marmolada il 2026-12-05. |
| Licenza | IPOTESI da confermare sul testo legale: dati Copernicus Sentinel liberi e gratuiti con attribuzione "Contains modified Copernicus Sentinel data [anno]". La pagina Terms della documentazione CDSE risponde 404. |

## Ortofoto nazionali AGEA 2023/2024 — ImageServer ArcGIS (verificato 2026-12-06)

| Voce | Esito |
|---|---|
| Segnalazione | FATTO: TopoAlpin (topoalpin.app) scarica le tessere del Trentino da `geoportale.agea.gov.it` (segnalato dall'utente). |
| Endpoint | FATTO: `https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_{anno}/ImageServer/tile/{z}/{y}/{x}` — EPSG:3857, tessere 256 px, pixel 0,2 m (fino a z19). JPEG dentro la copertura, PNG trasparente fuori. CORS: rimanda l'origine richiesta. Nessuna credenziale. |
| Copertura | FATTO (servizi per anno): 2022 Abruzzo, Liguria, Marche, Puglia, Sardegna, Sicilia, Toscana; 2023 Basilicata, Campania, Emilia-Romagna, Friuli Venezia Giulia, Lazio, Trentino-Alto Adige, Umbria; 2024 Calabria, Lombardia, Molise, Piemonte, Valle d'Aosta, Veneto. Mesi di volo non indicati. |
| Licenza | FATTO: note legali del geoportale (https://geoportale.agea.gov.it/legal-notes): ortofoto RGB in riuso con CC BY 4.0, dati di elevato valore (Reg. UE 2023/138). IPOTESI: la licenza vale anche per le tessere del servizio, non solo per i GeoTIFF scaricabili citati dal testo. |
| Informativa | FATTO: https://geoportale.agea.gov.it/privacy-cookie (titolare AGEA, Roma). |
| Limiti d'uso | Non trovati: nessun limite di richieste pubblicato. Il servizio è chiamato direttamente dal browser, senza Worker. |
| Prova nel visualizzatore | FATTO (2026-12-06, Chromium, set "Più recenti"): Canazei → AGEA 2023 al centro; Arabba e Marmolada sud (Veneto) → AGEA 2024; Selva → Alto Adige 2023 (la fonte provinciale resta sopra). 470 tessere AGEA, tutte 200. A z18 il dettaglio è paragonabile all'ortofoto TN 2015. |

## Terreno fuori dal Trentino-Alto Adige — verifica 2026-12-06

### Cosa usa Mapterhorn (fatto: https://download.mapterhorn.com/attribution.json)
| Zona | Fonte Mapterhorn | Passo |
|---|---|---|
| Svizzera | swissALTI3D (swisstopo, OGD) | 0,5 m |
| Austria | ALS-DGM BEV (CC BY 4.0); Carinzia, Salisburgo 1 m | 1 m |
| Baviera | DGM1 (CC BY 4.0) | 1 m |
| Slovenia | DMR ARSO (CC BY 4.0) | 1 m |
| Francia | IGN LiDAR HD (Licence Ouverte 2.0) | 0,5 m |
| Valle d'Aosta | DTM regionale (CC BY 4.0) | 2 m |
| Alto Adige | DGM 2,5 m (CC0) | 2,5 m |
| Trentino | LiDAR PAT 2014/2018 (CC BY 2.5) | 5 m |
| Lombardia | DTM 5×5 ed. 2015 (CC BY 4.0) | 5 m |
| Piemonte | DTM 5 ICE 2009–2011 (CC BY 4.0) | 5 m |
| Veneto, Friuli | nessuna fonte regionale nell'elenco → TINITALY (INGV, CC BY 4.0) | 10 m |

Nel visualizzatore le tessere Mapterhorn arrivano fino a z15. IPOTESI: dove la fonte è a 0,5–1 m il dettaglio è comunque limitato da z15, non dalla fonte.

### Veneto
| Voce | Esito |
|---|---|
| DTM regionale | FATTO (poster ASITA 2024, Regione Veneto): DTM "derivato" a 5 m da oltre 40 rilievi LiDAR, copertura LiDAR ~80% della regione; DTM 1 m da LiDAR 2017 e 2021 su Cortina. https://www.asita.it/wp-content/uploads/2024/12/poster_vincenzi_asita.pdf |
| Servizio | FATTO: `https://idt2-geoserver.regione.veneto.it/geoserver/ows` — WMS con `rv:DTM_RV_5m_3003` (10,56–13,25 E, 44,72–46,75 N) e `rv:DTM_2m_clip` (Cortina, 11,99–12,26 E, 46,46–46,68 N); `Fees`/`AccessConstraints` NONE; CORS rimanda l'origine (verificato con github.io). WCS **disabilitato** ("Service WCS is disabled"). `GetMap` in `image/geotiff` restituisce un'immagine colorata (palette/RGB), non le quote: **non usabile come terreno**. |
| Licenza | FATTO: dati cartografici regionali in IODL 2.0 con attribuzione alla Regione del Veneto (https://www.regione.veneto.it/web/ambiente-e-territorio/condizioni-di-utilizzo-geoportale). |
| Scaricamento | NON VERIFICATO: il geoportale https://idt2.regione.veneto.it/ risponde "il servizio non è disponibile" dal browser automatico (2026-12-06). Contatto indicato dalla Regione: idt@regione.veneto.it. |

## Ortofoto dei paesi alpini confinanti (verificato 2026-12-06)

Tutti i servizi: WMTS in EPSG:3857, tessere 256 px, CORS `Access-Control-Allow-Origin: *`, nessuna credenziale. Prova di tessera da origine github.io.

| Paese | Endpoint | Zoom | Fuori copertura | Licenza e limiti |
|---|---|---|---|---|
| Svizzera | `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg` | fino a z20 (z21 → 400) | bianco opaco da z10; z8–9 panoramica anche oltre confine | FATTO: geodati gratuiti swisstopo, uso libero anche commerciale con citazione della fonte; fair use WMTS 1200 richieste/minuto, 631 milioni/anno (https://www.geo.admin.ch/en/general-terms-of-use-fsdi). IPOTESI: dicitura "© swisstopo" (record INSPIRE, non la pagina "source reference", che non si è caricata). |
| Austria | `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg` | fino a z19 | bianco opaco o 404 **senza CORS** (il browser lo vede come errore di rete); z8 panoramica oltre confine | FATTO: CC BY 4.0 (OGD Österreich), dicitura "Datenquelle: basemap.at" con link (https://basemap.at/en). 29 cm, 15 cm nelle aree di dettaglio (dichiarato). Limiti di richieste non trovati. |
| Baviera | `https://wmtsod1.bayernwolke.de/wmts/by_dop/smerc/{z}/{x}/{y}` (dal GetCapabilities ufficiale `geoservices.bayern.de/od/wmts/geobasis/v1`) | fino a z19 | bianco opaco a ogni zoom | FATTO: `Fees: kostenfrei`; uso commerciale e non, con la dicitura delle note d'uso (https://geodaten.bayern.de/odd/m/3/pdf/WMTS_Nutzungshinweise.pdf). Risoluzione del WMTS non indicata (0,4 m: IPOTESI dal WMS DOP40). |
| Francia | `https://data.geopf.fr/wmts?…LAYER=ORTHOIMAGERY.ORTHOPHOTOS&TILEMATRIXSET=PM…` | fino a z19 | 404 da z13; **fino a z12 satellitare con nubi anche fuori dalla Francia** | FATTO: BD ORTHO, Licence Ouverte (scheda cartes.gouv.fr IGNF_BD-ORTHO), 20 cm, ciclo triennale. Limiti di richieste: pagina "Limite d'usage" non letta. |

Scelte nel visualizzatore (misurate in Chromium, 2026-12-06): il bianco piatto si toglie con il filtro già usato per il Trentino (protocollo `whitemask://`), che trasforma anche 404 ed errori di rete in tessera vuota (altrimenti MapLibre stira la tessera genitore: visto a Zermatt con la Francia z12). Livello minimo: z10 per Svizzera e Austria, z13 per la Francia. Ordine: Baviera < Svizzera < AGEA/Austria/Francia < Alto Adige. Viste controllate: Zermatt (SWISSIMAGE), Cervino lato italiano (AGEA 2024), Engadina (SWISSIMAGE), confine Svizzera–Italia al Passo del Groppo, Innsbruck e Zugspitze (basemap.at), Chamonix (IGN). Slovenia: ortofoto GURS CC BY 4.0, ma il WMTS è in EPSG:3794 (IPOTESI dai metadati): non usabile senza riproiezione, rinviata.

Terreno a confronto (misura 2026-12-06): le tessere Mapterhorn oltre z15 esistono in Svizzera e Austria (z17) e Slovenia (z16); rispetto a z15 ingrandita, scarto RMS 1,3 m al Cervino (max 34 m), 0,4 m al Grossglockner, 0,3 m al Triglav, 0,05 m all'Ortles (z17 ricampionata). A vista la differenza al Cervino è minima: lasciato maxzoom 15.

## Limiti d'uso del sito pubblicato (verificato 2026-12-06)

| Servizio | Limite | Fonte |
|---|---|---|
| CDSE Sentinel Hub (piano gratuito) | FATTO: 10.000 richieste/mese, 300/minuto (vedi sezione Sentinel-2). Oltre: le tessere "Sentinel-2 del giorno" falliscono e si vede il mosaico 2024. Dal 2026-12-06 l'area servita era l'arco alpino, dal 2026-12-07 tutto il mondo (`worker/s2Region.ts`): la quota non cresce con l'area ma con le viste nuove, condivise ora su tutto il mondo (stima invariata: circa 200 viste nuove al mese, IPOTESI da misurare sul conto CDSE). | https://documentation.dataspace.copernicus.eu/Quotas.html |
| Cloudflare Web Analytics | FATTO (2026-12-06): gratuito, senza cookie, script `static.cloudflareinsights.com/beacon.min.js` solo sul sito pubblicato. IPOTESI da verificare: nessun limite rilevante per questo volume di visite. | https://developers.cloudflare.com/web-analytics/ |
| Cloudflare Worker (piano gratuito) | FATTO: 100.000 richieste/giorno, azzerate a mezzanotte UTC; oltre → errore 1027 (solo l'ortofoto Trentino smette di caricare, il resto funziona). 10 ms di CPU per richiesta, nessun limite al secondo. Ogni tessera PAT servita dal Worker conta, anche se in cache sul bordo; il Worker imposta `Cache-Control: max-age` 7 giorni, quindi le visite ripetute dallo stesso browser non contano. Misura 2026-12-06: 43–66 tessere PAT per vista al primo caricamento → stima (IPOTESI) ~500–2000 sessioni al giorno sul Trentino prima del limite. | https://developers.cloudflare.com/workers/platform/limits/ |
| GitHub Pages | FATTO: sito ≤ 1 GB (build attuale ~14 MB, Cesium incluso), 100 GB/mese di banda (limite "soft"), possibili risposte 429. | https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits |
| WMS PAT | FATTO: GetCapabilities `Fees: NONE`, `AccessConstraints: NONE`; nessun limite di richieste pubblicato trovato. La cache del Worker (7 giorni) riduce le richieste al server provinciale. | GetCapabilities WMS PAT |
| WMTS/WCS Alto Adige | FATTO: "geoservizi liberi e gratuiti", nessun limite pubblicato trovato; CORS verificato da origine github.io e localhost. Le richieste WCS del DEM HD (6 alla volta per utente) vanno direttamente al server provinciale. | https://natur-raum.provinz.bz.it/de/geodienste-nutzen |
| Mapterhorn | FATTO: nessun limite né chiave dichiarati per `tiles.mapterhorn.com` (pagina Data Access; infrastruttura sostenuta da Cloudflare). | https://mapterhorn.com/data-access/ |
| Mapterhorn `si` al confine con la Slovenia | FATTO (2026-12-08, tessere z16 decodificate): tra Bagnoli della Rosandra, Val Rosandra e Monte Stena (circa 13,859–13,89 E, 45,605–45,628 N) la fonte `si` (ARSO DMR 1 m) copre territorio italiano con un riempimento artificiale (pianoro costante a 417,1 m e rampe lisce) che sostituisce TINITALY: San Michele +184 m, Monte Stena −125 m rispetto alle quote OSM; gradini rettilinei di 100–180 m. Dentro la Slovenia `si` coincide con OSM entro pochi metri. Non trovato in altri sei punti del confine. Segnalato a Mapterhorn: https://github.com/mapterhorn/mapterhorn/issues/384. Nessuna toppa nell'app. |
| EOxCloudless (EOX) | FATTO: uso non commerciale libero (CC BY-NC-SA), attribuzione visibile obbligatoria; nessun limite di richieste pubblicato per il WMTS. Uso commerciale = licenza EOX. | https://cloudless.eox.at/documentation/license |

## Lyngen Alps (Norvegia) — verificato 2026-12-07
| Voce | Esito |
|---|---|
| Terreno | FATTO: WCS Kartverket "Høyde DTM Sømløs" `https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm_somlos`, coverage `las_dtm`, EPSG:25833, `Fees NONE`, `AccessConstraints None`, CORS `*`. Licenza CC BY 4.0 (scheda DTM1 su data.norge.no). Solo WCS 1.0.0 dà GeoTIFF float32 (1.1 e 2.0: "does not support the coverage data type"). Griglia nativa 0,5 m misurata a Jiehkkevárri, Lenangen e sotto Holmbukttinden: a 0,25 m i valori si ripetono a coppie, a 0,5 m mai. Nessun NoData dichiarato. |
| Buchi | FATTO (misurato sotto Bredalsfjellet): ai passi 2, 4, 8, 16 m il servizio restituisce 0 su 2–15% dei pixel; a 0,5, 1 e 32 m nessuno. Una richiesta su ~10 ha restituito una pagina d'errore ArcGIS (HTML, HTTP 200). Nell'app: strato solo da z16 (≤ 0,84 m a 69,5° N), 0 = dato assente, un secondo tentativo. |
| Mapterhorn | FATTO (attribution.json): in Norvegia usa lo stesso DTM Kartverket a 1 m; a 69,5° N le tessere z15 valgono ~0,84 m. Il guadagno dell'app è quindi da 1 a 0,5 m, non oltre. |
| Ortofoto | FATTO: Norge i bilder richiede un token (`tilecache.norgeibilder.no` → "Token Required"; `wms.geonorge.no/skwms1/wms.nib` → utente non autenticato). La cache aperta `cache.kartverket.no` ha solo carte topografiche e nautiche. Nessuna ortofoto ad alta risoluzione libera trovata: sulle Lyngen resta EOxCloudless 10 m (e Sentinel-2 del giorno non copre la Norvegia). |
| Ortofoto Norge i bilder | FATTO (Kartverket, 2026-07; forum OSM): i servizi WMTS aperti sono stati chiusi, WMS/WMTS e download sono riservati agli enti di Norge digitalt; i privati possono guardare su norgeibilder.no o acquistare. |
| Esri World Imagery | FATTO (identify sul MapServer pubblico, 2026-12-07): sulle Lyngen WorldView-3 (Vantor, "Vivid"), SRC_RES 0,31 m, 12/07/2019 su Jiehkkevárri e 19/07/2025 in valle, livelli 12–18. Endpoint con chiave `ibasemaps-api.arcgis.com/.../World_Imagery/MapServer/tile/{z}/{y}/{x}?token=`, CORS `*`, senza chiave "Token Required" (HTTP 200, JSON). FATTO (location.arcgis.com, licensing-and-attribution e billing): uso con librerie open source come MapLibre ammesso; tutte le richieste con un token dell'account; attribuzione obbligatoria con "Powered by Esri"; tessere di mappa di base 2 milioni/mese gratis, poi 0,15 $ ogni 1000; il consumo oltre la quota è spento di default e senza di esso il servizio si ferma; chiavi valide al massimo un anno, con referrer consigliati. IPOTESI: che World_Imagery su ibasemaps rientri nella voce "Basemap tiles" (fonti di terzi). NON VERIFICATO: testo esatto dell'attribuzione (pagina Esri vuota) e liceità del salvataggio offline: le tessere Esri sono escluse dalla cache. Statiche "Static Basemap Tiles": solo imagery con etichette incise, scartate. |
| Esri, cache e offline | FATTO (ArcGIS Location Platform Agreement, rev. 21/11/2025, art. 3.1.d.6, https://www.esri.com/content/dam/esrisites/en-us/media/legal/platform/platform-legal.pdf): "Neither Customer nor Application Users may scrape, download, or extract Resultant Output, nor cache or store Resultant Output except as outlined herein: A. Customer may allow pre-caching of Resultant Output as permitted by the caching headers … returned by Location Services to the extent necessary for enabling or optimizing the use of the Customer Application". Art. 3.1.d.2: un risultato serve un solo utente. Art. 7.3.b: a fine abbonamento va svuotata la cache lato client. E300 nota 10: vietato l'uso programmatico dei token per esportare volumi di tessere. FATTO (misurato sul sito, 2026-12-07): le tessere World Imagery hanno `Cache-Control: max-age=86400` (24 h). CONCLUSIONE: cache del browser fino a 24 h ammessa; copie offline di 30 giorni e "Scarica questa zona" non ammessi (le tessere scadrebbero dopo 24 h). Termini aggiuntivi dei fornitori di dati (esri.com/legal/third-party-data) non letti. |
| Esri, Alpi (identify, 2026-12-07) | Piz Boè e Selva 3/9/2025, Trento 3/8/2025: Vantor 0,31 m; Adamello 12/9/2022 0,5 m; Monte Bianco 5/3/2025 0,34 m (inverno); Tre Cime 1/10/2023 0,46 m; Cervino swisstopo 2023 0,1 m; Triglav GURS 2023 0,25 m. Livelli 12–19. Le ortofoto ufficiali già in uso (0,1–0,3 m) restano più dettagliate dove ci sono. |
| Privacy Esri | https://www.esri.com/en-us/privacy/overview |
| Privacy | FATTO: informativa Kartverket https://www.kartverket.no/om-kartverket/personvern (HTTP 200). |

## Attribuzioni sulla mappa (verificato 2026-12-07)
FATTO: OSMF Attribution Guidelines (https://osmfoundation.org/wiki/Licence/Attribution_Guidelines): l'attribuzione non deve richiedere interazione per essere vista; si può comprimere solo dopo un'interazione, un clic su "x" o 5 secondi, lasciando le licenze raggiungibili da un pulsante (i); la dicitura è "OpenStreetMap", preferibilmente collegata a /copyright. EOxCloudless (https://cloudless.eox.at/documentation/license): "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data <anno>)", da mostrare "clearly visible" nell'interfaccia della mappa; la pagina è un riassunto della licenza EOX 1.2 (testo legale non letto). CC BY 4.0, 3(a)(2): attribuzione "in any reasonable manner based on the medium", anche con un collegamento. Scelta: riga breve sempre visibile (OpenStreetMap collegato, "EOxCloudless by EOX (Copernicus Sentinel 2024)"), testi completi dietro "ⓘ Fonti". IPOTESI: la forma breve di EOX basta come "clearly visible"; da ricontrollare sul testo legale.

## Cache HTTP delle fonti (misurato 2026-12-07, intestazione `Cache-Control`)
FATTO (risposte reali delle tessere): Mapterhorn 7 giorni, EOX 7 giorni, basemap.at 14 giorni, IGN 21 giorni, AGEA 12 ore, swisstopo 1 ora con ETag, WMTS/WCS Bolzano nessuna intestazione, GitHub Pages (HTML) 10 minuti. Per questo l'uso offline usa una cache propria del service worker (30 giorni) invece di affidarsi alla cache HTTP. basemap.at risponde 404 senza CORS fuori copertura (il browser vede un errore di rete); AGEA risponde 404 con CORS.

## Etichette (nomi di cime, località, strade) — opzioni verificate 2026-12-06

| Fonte | Esito |
|---|---|
| OpenFreeMap | FATTO: TileJSON `https://tiles.openfreemap.org/planet` → tessere vettoriali OpenMapTiles z0–14 con strati `place`, `mountain_peak`, `transportation_name`, `water_name`, `poi`, `aerodrome_label`. Font `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf` (Noto Sans Regular/Bold/Italic, HTTP 200). Dal sito ufficiale: gratuito, "no registration… no API keys", "no limits on the number of map views or requests", uso commerciale ammesso, attribuzione obbligatoria (OpenMapTiles, OpenStreetMap). Nessuno SLA. FATTO (2026-12-08, 9 tessere z14 Canazei–Pordoi decodificate): `transportation` ha strade per classe, `track`, `path` (path, footway, steps, cycleway), `aerialway`, campi `mtb_scale` (circa metà dei sentieri), `bicycle`, `foot`, `surface`; `transportation_name` ha i percorsi nei campi `route_N_network/ref/name` (lwn: numeri SAT/AVS, rwn: Alte Vie, nwn: Sentiero Italia, iwn: Via Alpina). NON presenti: `sac_scale`, ferrate, piste da sci; nel campione nessun percorso ciclistico (lcn/rcn). |
| Uso nell'app | FATTO (misurato 2026-12-06 in Chromium, nessun errore HTTP): cime alla Sella a zoom 13,2: 40 etichette (es. Piz Boè 3152 m, Sasso Pordoi 2950 m, Passo Pordoi); Bolzano a zoom 13,5: 26 nomi di strade, 20 quartieri, 8 corsi d'acqua; Canazei a zoom 15,5: 11 strade, 7 corsi d'acqua. Nomi: `name:it`, altrimenti `name`. Alcuni nomi OSM sono ladini o misti (es. "Strèda Dolomites"), alcuni sentieri hanno come nome il numero ("3A"). |
| VersaTiles | FATTO: TileJSON `https://tiles.versatiles.org/tiles/osm/tiles.json`, schema Shortbread z0–14 con `place_labels`, `mountain_peaks`, `street_labels`, `water_*_labels`. Termini d'uso non ancora letti. |
| Photon (ricerca) | FATTO (2026-12-06): `https://photon.komoot.io/api/?q=…&lon=…&lat=…&limit=…` (tutto il mondo, priorità alla vista: "san martino" dalle Dolomiti dà prima San Martino di Castrozza, San Martino in Badia, Pale di San Martino), dati OSM, suggerimenti mentre si scrive ("piz bo" → Piz Boè, natural/peak). Dal sito: "please be fair - extensive usage will be throttled", nessuna garanzia di disponibilità. `lang=it` → HTTP 400 (lingue: default, de, en, fr): si usa il nome locale. Nell'app: una richiesta dopo 280 ms di pausa nella digitazione, quella precedente annullata (misurato: 1 richiesta per "rifugio boe" digitato a 60 ms per tasto). |
| Nominatim | FATTO: la usage policy vieta l'autocompletamento lato client e chiede al più 1 richiesta/s. FATTO (2026-12-08): usato solo come ripiego su Invio quando Photon non risponde; `format=jsonv2&addressdetails=1&accept-language=it`, `viewbox` non vincolante attorno alla vista; risposta in 0,65 s. Un luogo può arrivare due volte (Bastia: `town` e `municipality` a 8 km): doppioni con lo stesso nome entro ~12 km tolti. |
| Photon (stato) | FATTO (2026-12-08): `https://photon.komoot.io/api/…` senza risposta oltre 15–20 s (anche `/reverse`), mentre la pagina principale risponde 200; segnalato dall'utente anche dal sito pubblicato. Caso simile: issue komoot/photon#1152 (ottobre 2026, risposta dei manutentori: blocco automatico per uso eccessivo, "set up your own Photon instance"). IPOTESI: blocco della rete o guasto del servizio; non distinguibile da qui. |
| Curve di livello | FATTO (2026-12-06): calcolate nel browser da maplibre-contour 0.2.0 (BSD-3-Clause, https://github.com/onthegomap/maplibre-contour, citata negli esempi ufficiali MapLibre) dalle tessere Mapterhorn, in un worker; `sparse` ricade sui genitori dove Mapterhorn dà 404. Equidistanza 200/100/50/20 m (z9/11/13/14+), minimo 20 m per scelta. Misurato in Chromium: vista dall'alto a z13,2 → curve ogni 50 m, z17 → ogni 20 m; tutte le quote multiple di 20 o 50 m; Garda a z15 generato senza errori. Le curve vengono dal DEM a 2,5–5 m, non dal LiDAR 0,5 m: servono a leggere la forma, non a misurare. |
| Sentieri OSM Nord-Est (Geofabrik) | FATTO (2026-12-08): `https://download.geofabrik.de/europe/italy/nord-est-latest.osm.pbf`, 628.378.405 byte, MD5 verificato con il file `.md5` ufficiale, Last-Modified 2026-12-08; confine `nord-est.poly` (910 punti: Trentino-Alto Adige, Veneto, Friuli-Venezia Giulia, Emilia-Romagna, riquadro lon 9,195–13,929, lat 43,730–47,100). Dati OpenStreetMap, licenza ODbL 1.0: attribuzione "© OpenStreetMap contributors"; le tessere derivate sono un "Produced Work" e restano pubbliche con l'attribuzione. Estrazione (`scripts/osm/extract_trails.py`, 32 s): relazioni di percorso hiking 11.666, mtb 611, bicycle 728, ski/piste 353; 795.955 tratti in `trail`, 7.269 in `piste`. Archivio z9–14 109,6 MiB. Nelle tessere del Pordoi (z14,5): `sac_scale` su 94 tratti su 482, 13 combinazioni di numeri; al Brenta (z14): `sac_scale` su 226 su 348. IPOTESI: aggiornamento manuale (rifare estrazione e caricamento), nessun aggiornamento automatico. |
| MapTiler, Protomaps API | IPOTESI: richiedono chiave API; esclusi per la regola "niente credenziali". |
| Toponomastica provinciale (BZ trilingue, Dizionario toponomastico trentino) | Non ancora verificato: servizi e licenze da cercare. |

## Luoghi del prototipo — Piccole Dolomiti (verificato 2026-12-08)
- FATTO: Cima Carega, nodo OSM 304859594 (API OSM 0.6, riquadro attorno alla cima): 45.7239595 N, 11.1300888 E, `ele=2259`, `wikidata=Q3676726`.
- FATTO: it.wikipedia "Cima Carega": 2259 m s.l.m., cima più alta del Gruppo della Carega e delle Piccole Dolomiti; it.wikipedia "Piccole Dolomiti": sottogruppi Tre Croci, Carega, Sengio Alto, Pasubio (quest'ultimo non sempre incluso), al confine tra le province di Vicenza, Trento e Verona.
- Vista scelta (centro 11.1500, 45.7240, zoom 12,4, direzione −55°, inclinazione 62°): verificata a vista in Chromium, inquadra Carega, Sengio Alto, Baffelan e Due Sorelle. Overpass e Photon non raggiungibili dalla macchina di prova quel giorno (timeout).
## Posizioni condivise da altre app (verificato 2026-12-08)

| Tema | Esito |
|---|---|
| Web Share Target | FATTO (https://developer.chrome.com/docs/capabilities/web-apis/web-share-target): Chrome Android 76+, Chrome desktop 89+; l'app deve essere installata; `share_target` con `action`, `method` GET e `params` `title`/`text`/`url`; "on Android the `url` field will be empty", i link arrivano spesso in `text` (a volte in `title`); un solo `share_target` per manifest; consigliato mettere in cache la pagina dell'azione. FATTO (MDN browser-compat-data, `manifests/webapp/share_target`): Safari e Safari iOS non supportato (webkit.org/b/194593), Firefox non supportato, WebView Android no. |
| protocol_handlers / registerProtocolHandler | FATTO (MDN, registerProtocolHandler): `geo` è tra gli schemi ammessi senza prefisso `web+`; handler HTTPS della stessa origine con `%s`. FATTO (MDN browser-compat-data): `protocol_handlers` nel manifest Chrome desktop 96+, Chrome Android no, Safari e Firefox no; `registerProtocolHandler` con `geo` Chrome desktop 30+ e Firefox, Chrome Android no. Conclusione: la voce `geo` nel manifest serve solo su Chrome desktop (Windows, macOS, Linux) con l'app installata. |
| Menu "Apri con" di Android | FATTO (https://web.dev/articles/webapks): una WebAPK registra filtri d'intenti solo per gli URL dentro il proprio `scope` (origine + percorso). Quindi non può comparire per i link `maps.google.com` (dominio Google) e, senza `protocol_handlers` su Android, nemmeno per `geo:`. IPOTESI: il menu con Google Maps, Komoot, Suunto che l'utente vede su WhatsApp è il selettore di Android per un intento `geo:` o per un link di Google Maps; non verificato su un telefono. |
| Formato di WhatsApp | IPOTESI (non da fonte ufficiale): i messaggi di posizione portano a `https://maps.google.com/maps?q=LAT%2CLNG&z=17&hl=…` e la condivisione da Google Maps manda nome, indirizzo e un link breve `https://maps.app.goo.gl/…`. Il link breve rinvia a un link completo che può contenere coordinate (`@lat,lng`, `!3d…!4d…`, `q=lat,lng`) o solo nome e indirizzo (`q=Nome,+Indirizzo&ftid=…`): per questo caso la ricerca per nome. Da confermare con condivisioni reali dopo la pubblicazione. |
| iOS | FATTO (MDN browser-compat-data): Safari iOS non supporta né `share_target` né `protocol_handlers`; le app web installate su iPhone non possono ricevere condivisioni. Ripiego: copiare il link o le coordinate e incollarli nella ricerca (non implementato). |
## Archivio Strava e file di attività (verificato 2026-12-08)
| Voce | Esito |
|---|---|
| Come si chiede l'archivio | FATTO (https://support.strava.com/hc/en-us/articles/216918437-Exporting-your-Data-and-Bulk-Export, pagina datata 2026-09-14, "Bulk Export"): da Strava.com, Settings → My Account → "Download your account" → "Get Started" → "Request download"; "You will receive an email with a link to download your data (this may take a few hours)"; disponibile dal 25 maggio 2018; l'esportazione si fa solo dal sito web. La pagina NON descrive il contenuto dell'archivio. Le diciture "Download or delete your account" / "Request archive" e quelle italiane non sono state viste su una pagina ufficiale: IPOTESI. |
| Formati dei file | FATTO (stessa pagina): "Export Original" restituisce il file "in the format in which it was originally uploaded", spesso FIT; GPX ("GPS waypoints") e TCX (anche frequenza cardiaca, cadenza, potenza) solo per attività con GPS. |
| Struttura dell'archivio | FONTI DI TERZI (non Strava): cartelle `activities/`, `clubs/`, `media/`, `routes/` e vari `.csv` in cima; in `activities/` file `.fit.gz`, `.gpx`, `.gpx.gz`, `.tcx.gz` (https://redback-operations.github.io/redback-documentation/docs/project-3/research/strava-bulk-export-data-description ; https://github.com/mattpopovich/ParseStravaBulkExport ; forum https://communityhub.strava.com/developers-api-7/strava-bulk-data-activity-file-ids-don-t-match-the-activities-csv-activity-id-1805 con l'esempio `3517781504.fit.gz`). Nell'app: si accettano tutte le varianti, con o senza .gz, e una cartella principale qualsiasi nello zip. |
| activities.csv: colonne | FONTI DI TERZI: il parser Strava di Timelinize (https://gitdab.com/cobertos/timelinize/src/branch/main/datasources/strava/strava.go) usa "Activity ID", "Activity Date", "Activity Name", "Activity Type", "Activity Description", "Elapsed Time", "Moving Time", "Distance", "Elevation Gain", "Filename" e molte altre; commento: "some field names are repeated". Forum Strava (2024): il numero nel nome del file NON corrisponde all'"Activity ID"; il legame è la colonna "Filename". Timelinize segnala anche nomi di file "#error#" (difetto dell'esportazione). IPOTESI (nessuna fonte): la prima "Distance" è nelle unità dell'utente (km o miglia) e la seconda in metri; "Elevation Gain" in metri; "Activity Date" in inglese tipo "Jan 5, 2020, 9:15:32 AM" e in UTC; "Activity ID" uguale al numero di strava.com/activities/… (un utente del forum dice di no: da verificare con un archivio reale); intestazioni tradotte negli archivi in italiano. CONSEGUENZE nell'app: la distanza si sceglie tra le colonne ripetute confrontandola con la traccia; la data viene dal file e solo in mancanza dal CSV; intestazioni sconosciute → colonna del file trovata dal contenuto, il resto dai file. |
| Formato FIT | FATTO dalla specifica del protocollo FIT (Garmin FIT SDK, "FIT Protocol" e profilo `Profile.xlsx`, conoscenza della specifica, non riletta oggi): intestazione di 12 o 14 byte con ".FIT", messaggi di definizione e dati con tipo locale, intestazione a timestamp compresso, campi per sviluppatori; record (20): `position_lat`/`position_long` sint32 in semicerchi, `altitude` uint16 ed `enhanced_altitude` uint32 con scala 5 e offset 500, `timestamp` (253) in secondi dal 1989-12-31 UTC; session (18): `sport` 5, `sub_sport` 6, `start_time` 2, `total_timer_time` 8, `total_distance` 9, `total_ascent` 22. IPOTESI: i numeri di `sub_sport` usati per distinguere MTB (8), gravel (46), e-MTB (47), trail (3), sci alpinismo (37) non sono stati ricontrollati sul profilo ufficiale; se sbagliati, cambia solo il colore dell'attività (il CSV di Strava ha comunque la precedenza). |
| GPX, TCX | FATTO: GPX 1.1 (https://www.topografix.com/GPX/1/1/) `trkpt` con `lat`/`lon`, `ele`, `time`; TCX (schema Garmin TrainingCenterDatabase v2) `Trackpoint` con `Time`, `Position/LatitudeDegrees`, `LongitudeDegrees`, `AltitudeMeters`, `Activity Sport`. IPOTESI (segnalazioni di utenti, non verificata): i TCX dell'archivio Strava iniziano con spazi prima di `<?xml`, che i parser XML rigorosi rifiutano; l'app usa espressioni regolari e non ne risente. |
| Strumenti del browser | FATTO (https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream, letta 2026-12-08): formati "gzip", "deflate", "deflate-raw" (e "brotli", "zstd" con supporto parziale); disponibile nei Web Worker; Baseline "widely available", in tutti i browser da maggio 2023. Conoscenza non riletta oggi: IndexedDB disponibile nei Web Worker, `DOMParser` no. Misurato: import nel worker funzionante in Chromium (Playwright) e in Node 24 (test). |
| Licenza e API Policy | FATTO: l'archivio è dato dell'utente ottenuto dal sito di Strava, non tramite l'API, quindi gli obblighi dell'API Agreement/Policy (cache 7 giorni, ecc.) non si applicano alle tracce importate. "View on Strava" segue comunque le brand guidelines (grassetto arancio #FC5200). |

## Strava API v3 — profilo personale (verificato 2026-12-08)
| Voce | Esito |
|---|---|
| OAuth | FATTO (https://developers.strava.com/docs/authentication/): autorizzazione `GET https://www.strava.com/oauth/authorize` con `client_id`, `redirect_uri` ("must be within the callback domain specified by the application"; `localhost` e `127.0.0.1` sempre ammessi), `response_type=code`, `approval_prompt` (auto/force), `scope` (separati da virgola), `state` (restituito nel ritorno). Scambio `POST https://www.strava.com/oauth/token` con `client_id`, `client_secret` (obbligatorio, "should never be shared"), `code`, `grant_type=authorization_code`. Rinnovo con `grant_type=refresh_token`: il refresh token "can change anytime" e il vecchio è invalidato subito. Token di accesso validi 6 ore. Gli ambiti concessi tornano nel ritorno (`scope=`): l'utente può togliere caselle. Revoca: `POST https://www.strava.com/oauth/revoke` (dal 2026-06-01; unica dal 2027-06-01) con `token` e Basic auth `client_id:client_secret`; il vecchio `/oauth/deauthorize` sarà dismesso. CONSEGUENZA: scambio, rinnovo e revoca passano dal Worker (secret `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`). |
| Ambiti | FATTO: `activity:read` = attività visibili a tutti e ai follower, senza i dati delle zone private; `activity:read_all` = anche "Solo io" e le zone private. L'app chiede `activity:read_all` (uso personale: l'utente vede le proprie) e accetta anche `activity:read`. |
| Limiti | FATTO (https://developers.strava.com/docs/rate-limits/): per applicazione 200 richieste/15 min e 2.000/giorno; letture 100/15 min e 1.000/giorno; finestre a :00, :15, :30, :45, giornaliera a mezzanotte UTC; oltre: `429` con JSON. Intestazioni `X-RateLimit-*` e `X-ReadRateLimit-*`. |
| Elenco attività | FATTO (https://developers.strava.com/docs/reference/ e /docs/): `GET /athlete/activities` con `before`, `after`, `page`, `per_page` (predefinito 30, "up to 200"); ambito `activity:read`, le "Solo io" solo con `read_all`. SummaryActivity contiene `id`, `name`, `sport_type`, `type`, `start_date_local`, `distance`, `total_elevation_gain`, `moving_time`, `private` e `map.summary_polyline` (formato "Google encoded polyline algorithm"). IPOTESI (non dichiarata dalla documentazione): precisione 1e-5 come nell'algoritmo Google standard; la polilinea riassuntiva è semplificata, adatta a tracce e mappa di calore ma non a misure fini. Nessun flusso GPS per attività: 1 richiesta ogni 200 attività. |
| CORS | FATTO (misurato 2026-12-08 con curl, senza credenziali): `OPTIONS https://www.strava.com/api/v3/athlete/activities` con Origin `https://marcorobol.github.io` → 200, `access-control-allow-origin: *`, `access-control-allow-headers: authorization`, metodi GET/POST/PUT/DELETE; `GET` senza token → 401 con lo stesso `allow-origin: *`. Nessun `Access-Control-Expose-Headers`: il browser NON legge `X-RateLimit-*` (si limita il numero di pagine e ci si ferma al 429). `OPTIONS /oauth/token` → `allow-origin: *`, ma lo scambio richiede comunque il secret. Discussioni nel forum Strava (2025) riportano CORS mancante per alcune origini non HTTP (WKWebView): IPOTESI che con origini HTTPS normali resti aperto. |
| API Agreement | FATTO (https://www.strava.com/legal/api, in vigore dal 2026-06-01): i dati di un utente "can only be displayed or disclosed in your Developer Application to that user", anche se pubblici; niente app che "compete with or replicate Strava functionality"; un token per una sola applicazione; alla cessazione i dati vanno cancellati. |
| API Policy | FATTO (https://www.strava.com/legal/api_policy, in vigore dal 2026-06-01): §6.2 cache al più 7 giorni; §6.3 le cancellazioni dell'utente su Strava vanno riflesse entro 48 ore; §7.4 alla revoca o cancellazione dell'account i dati vanno cancellati (entro 30 giorni); §5.5 niente "Persistent Index"; §5.3 niente uso per IA/ML; §5.4 niente analisi dei dati per migliorare prodotti; §3.3(a) livello Standard limitato a 10 utenti registrati, "hobbyists, side projects", e Strava può chiedere che lo sviluppatore abbia un abbonamento attivo. CONSEGUENZE nell'app: copia solo nel browser dell'utente, riscaricata dopo 48 ore e cancellata dopo 7 giorni anche senza rete; "Scollega" revoca e cancella; dati mai inviati al Worker né ad altri. IPOTESI: la mappa di calore delle sole proprie attività, vista solo dal proprietario, non è "competitiva" (la policy non nomina le heatmap; la heatmap personale è una funzione a pagamento di Strava): rischio da tenere presente, da chiedere a developers@strava.com se il sito diventasse pubblico per altri. |
| Condivisione di una traccia propria | FATTO (riletti 2026-12-23): Policy §2.3 dati mostrati "only to that user", §6.2 non a "any third party other than the Strava user"; la sintesi dell'Agreement dice invece "without explicit consent" e la Policy §5.13 "without the prior express consent of that user"; §6.6 l'utente può sempre esportare i propri dati. INTERPRETAZIONE: per i dati dell'API la condivisione con terzi probabilmente non è ammessa, anche se il testo sul consenso non è coerente; per i file esportati dall'utente nessun limite trovato. DECISIONE DELL'UTENTE (2026-12-23): pulsante attivo anche per le attività dell'API, solo su sua azione, traccia nel link e nessun server. Rischio accettato: revoca dell'accesso API. Da chiarire con developers@strava.com. |
| Brand guidelines | FATTO (https://developers.strava.com/guidelines/, rev. 2025-09-29): per l'interoperabilità usare "Powered by Strava" o "Compatible with Strava"; collegamenti ai dati originali con il testo "View on Strava", leggibile e riconoscibile come link (grassetto, sottolineato o arancio #FC5200); niente "Strava" nel nome dell'app, loghi non modificati né più evidenti del nome dell'app. Nell'app: testo "Powered by Strava" nel pannello e nelle attribuzioni (senza il logo ufficiale, non scaricato), "View on Strava" in grassetto arancio nel popup. |
| Scialpinismo in OSM (archivio sentieri Nord-Est) | FATTO, misurato il 2026-12-09 su `trails.geojsonl` (estratto Geofabrik 2026-12-08), riquadro 10,38–12,48 E, 45,67–47,09 N (primo punto del tratto): `piste:type` contenente `skitour` 123 tratti, ~183 km, 18 nomi distinti; discesa 3.226 tratti (~1.809 km), fondo 1.711 (~889 km). Relazioni `route=ski`: 1.013 tratti, ~485 km, di cui 810 coincidono con vie `piste:type=nordic` e 52 `downhill` (anelli da fondo e piste), quindi non usate come scialpinismo. ODbL, già attribuita. |
| Camptocamp.org (itinerari di scialpinismo) | Verificato il 2026-12-09. LICENZA, FATTO dalla pagina ufficiale "Licenze dei contenuti" (articolo 106728, letto tramite `https://api.camptocamp.org/articles/106728?l=it` perché il sito si carica con JavaScript): testo e coordinate di cime, itinerari, rifugi sono contenuto collaborativo di Camptocamp-Association, testo con CC BY-SA 3.0, coordinate geografiche con CC BY-SA e ODbL; gite (uscite), pagine utente e articoli personali CC BY-NC-ND (non usabili modificati); messaggi dei forum sotto copyright. Ogni documento dell'API riporta `license` e `attribution_url` (cronologia degli autori). API, FATTO: pubblica, senza autenticazione; l'articolo ufficiale "API C2C V6" (838875) ne mostra l'uso con curl e rimanda al codice (github.com/c2corg/v6_api, AGPL). Nessuna condizione d'uso specifica trovata; nel codice (`c2corg_api/security/rate_limiting.py`, `config/env.default`) i limiti riguardano login, recupero password e modifiche degli utenti, non la lettura: IPOTESI, per la lettura valgono solo limiti del server non documentati, quindi poche richieste e una copia statica. RIQUADRO EPSG:3857, FATTO per verifica (punto 1175085, 5847924 → 10,556 E, 46,420 N, Valfurva). COPERTURA, misurata con 8 richieste da 100 (`/routes?act=skitouring&bbox=1155000,5727000,1390000,5952000`): 772 itinerari, di cui 289 in provincia di Bolzano, 139 di Trento, 122 Tirolo, 111 Sondrio, 76 Belluno; 123 con traccia (`has_geom_detail`), 649 solo con un punto; dislivello in 749, esposizione in 661, difficoltà sci (`ski_rating`) in 298; qualità 5 ottima, 122 buona, 631 media, 14 bozza; titoli in italiano per 632 (gli altri in francese o inglese). Il punto dell'itinerario non è la cima: per l'itinerario 1899853 dista ~4,8 km dalla cima principale (waypoint 167056); IPOTESI, è un punto scelto dagli autori lungo l'itinerario (spesso la partenza o il centro), significato non documentato. |
| Camptocamp, come citare una copia | FATTO, 2026-12-09, articolo 106728 sezione "Copy from Camptocamp" (letto tramite `https://api.camptocamp.org/articles/106728?l=en`, la pagina web è un'app JavaScript): la sola menzione "camptocamp" non basta; servono autore (camptocamp.org per i contenuti collaborativi, il nome dell'utente per quelli personali), link al documento d'origine, nome della licenza e link alla sua descrizione. Contenuti collaborativi (itinerari, cime, rifugi, foto collaborative): testo e foto CC BY-SA, coordinate CC BY-SA e ODbL. Contenuti personali (uscite, profili, articoli personali, foto personali): testo, foto e coordinate CC BY-NC-ND, autore l'utente. I fatti (nomi, quote, difficoltà) si possono sempre riportare: le licenze coprono la forma, non l'informazione. Applicato: scheda itinerario e uscite con i quattro elementi. |
| Camptocamp, condizioni d'uso | FATTO, 2026-12-09, dall'articolo ufficiale 106731 "CGU: Conditions Générales d'Utilisation" (letto tramite `https://api.camptocamp.org/articles/106731?l=it`, traduzione automatica; fa fede il francese): sito fornito "così com'è" senza garanzie (cap. 2), nessuna responsabilità per l'uso delle informazioni in montagna (cap. 1.2), contenuti distribuiti con le licenze dell'articolo 106728 (cap. 3), link a qualsiasi pagina "autorizzati e fortemente incoraggiati" (cap. 5.1), legge francese (cap. 7). Nessuna clausola su API, accesso automatico o limiti di richieste. IPOTESI: la lettura via API è ammessa nei limiti delle licenze dei contenuti; il rifiuto delle origini esterne (400 "not allowed") è una scelta tecnica non motivata nei testi, e il Worker la aggira (decisione dell'utente): per correttezza conviene avvisare l'associazione (forum o info@camptocamp.org). |
| Camptocamp, uscite e chiamate dal browser | FATTO, 2026-12-09: `https://api.camptocamp.org/outings?act=skitouring&bbox=…` (stesso riquadro) → 1.904 uscite; su 100 recenti 59 con traccia (`has_geom_detail`); licenza per documento `CC-BY-NC-ND-3.0` (es. uscita 1969762). Su 20 itinerari senza traccia scelti a caso, 6 hanno almeno un'uscita con traccia fra le prime 30. Traccia `geom_detail`: MultiLineString EPSG:3857 con quota e tempo. Con intestazione `Origin: https://marcorobol.github.io` (o localhost) l'API risponde 400 `{"name":"Origin","description":"… not allowed"}`: dal browser del sito non si può chiamare; senza Origin (lato server) risponde. Open Data Hub Alto Adige (`tourism.api.opendatahub.com/v1/ODHActivityPoi?odhtagfilter=skitouren`): 215 gite di scialpinismo, 179 CC0 e 36 chiuse (titolare LTS), nessuna con `GpsTrack`: solo punti, non usate. Portali dati.trentino.it e data.civis.bz.it: nessun dataset per "scialpinismo"/"skitour" (ricerca a parola chiave). |
| Outdooractive (e alpenvereinaktiv.com, stessa piattaforma) | Verificato il 2026-12-09, NON USABILE. FATTO: per l'API serve una licenza a pagamento ("You must purchase an API license", https://developers.outdooractive.com/Overview/Guidelines.html); le condizioni dell'API (https://corporate.outdooractive.com/en/api-terms/) valgono solo per imprese (§1.3), con chiavi assegnate dal fornitore (§4.2), pubblicazione solo dopo approvazione (§5.1), licenza non trasferibile e divieto di ridistribuire i contenuti (§7), sincronizzazione ogni 24 h (§8.1). Le condizioni generali (lette su https://www.alpenvereinaktiv.com/de/agb.html) ammettono download e stampa solo per uso privato; riproduzione pubblica e cessione a terzi, GPX compresi, richiedono consenso scritto (§8); il widget per siti è un frammento HTML non modificabile (§10.1). Nessun programma Open Data né campo di licenza per itinerario trovato. NON LETTO: https://www.outdooractive.com/en/terms-of-use (404). |
| Heatmap globale di Strava | FATTO: non è un prodotto dell'API (nessuna documentazione su developers.strava.com; le tessere usano firme di sessione di utenti registrati, secondo la wiki OSM). Non usata. |
| Privacy Strava | https://www.strava.com/legal/privacy |

## Strava API — termini ricontrollati (2026-12-30)
Pagine ufficiali lette: /legal/api e /legal/api_policy (in vigore dal 2026-06-01, invariate), /docs/getting-started/, /docs/rate-limits/, /docs/changelog/.
- FATTO: per creare un'app serve un abbonamento Strava ("A Strava subscription is required"); Policy §3.3(a): livello Standard soggetto a requisiti di abbonamento per lo sviluppatore "or specified end users".
- FATTO: un'app nuova ammette solo il proprio account; 10 atleti con l'aggiornamento dal pannello, oltre serve una revisione non garantita. Limiti predefiniti: 200 richieste/15 min e 2.000/giorno (letture 100 e 1.000), doppie con 10 atleti.
- FATTO: cache al più 7 giorni (§6.2), cancellazioni riflesse entro 48 ore (§6.3), dati cancellati entro 30 giorni su richiesta o revoca (§7.4); vietato l'uso con IA (§5.3).
- FATTO (changelog): dal 2027-01-04 è disponibile la nuova base `https://api-v3.strava.com`; l'app usa `https://www.strava.com/api/v3`. Nessuna data di dismissione trovata: da ricontrollare.
- NON CONFERMATO: se la heatmap delle proprie attività sia ammessa (§5.4 parla di analisi e combinazione di dati).
- NOTA: la guida chiede i webhook per le revoche; l'app non li ha (nessun dato sul server).
- LIMITE: l'anteprima di un'area scaricata è un'immagine della mappa e può contenere tracce Strava visibili in quel momento.

## Heatmap di Suunto (verificato 2026-12-30): non usabili
- FATTO (https://apizone.suunto.com/, /faq, /apis): l'API dà allenamenti, attività giornaliere e invio di percorsi; nessun servizio di heatmap o tessere. Accesso solo ad aziende e organizzazioni, non per uso personale; contatto partners@suunto.com.
- FATTO (https://www.suunto.com/Terms-of-use/, in vigore dal 2025-09-01): uso privato non commerciale; vietato riprodurre, distribuire o conservare contenuti senza permesso scritto (§3) e ottenerli con metodi non espressamente ammessi (§4a); le heatmap mostrano le tracce più usate dagli utenti (§5).
- NON LETTO: la pagina delle heatmap (https://www.suunto.com/sports/heatmaps/ → 404).

## Intervals.icu — API e CORS (verificato 2026-12-30)
- MISURATO (curl senza credenziali): OPTIONS su elenco, `/file`, `/gpx-file`, `/streams` con origine `https://example.github.io` e `http://localhost:5173` → 200, origine riflessa, `authorization` ammessa; GET senza chiave → 401 con `access-control-allow-origin`. NON PROVATO con una chiave vera.
- FATTO (specifica https://intervals.icu/api/v1/docs): Basic (utente `API_KEY`) o Bearer OAuth; `GET /athlete/{id}/activities?oldest&newest`, `/activity/{id}/file` (originale, "Strava activities not supported"), `/gpx-file`, `/streams`, `/map` (`latlngs`).
- FATTO (https://forum.intervals.icu/t/api-access-to-intervals-icu/609): 5.000 richieste/giorno e 2.500/15 min con chiave; i dati arrivati da Strava non escono dall'API; nota del 2026-10-09 su un possibile blocco dei dati Garmin, stato attuale non confermato.
- FATTO (https://www.intervals.icu/api-terms/, in vigore dal 2026-12-31): conservazione dei dati ammessa con informativa e criterio di conservazione; un'app per più utenti deve usare OAuth, non le chiavi personali (§3.1, §8.2); chiavi mai nel codice distribuito (§3.3); attribuzione Garmin dove richiesta. Letto in parte.
- NON CONFERMATO: codice aperto (nessuna fonte lo dice); se l'API richieda il piano a pagamento.
- FATTO (https://www.intervals.icu/privacy-policy/, in vigore dal 2026-11-30): gestito da Intervals.icu Ltd (Londra); dati trasferiti e trattati in Germania e Finlandia, nuvola solo in regioni UE; app terze solo se autorizzate, revocabili da /settings.

## Controllo delle licenze (2026-12-30; interpretazioni, non un parere legale)
- FATTO: il repository è privato (`gh repo view`; l'indirizzo senza accesso dà 404) mentre il sito distribuisce codice GPL-2.0: il sorgente non è accessibile a chi riceve l'app.
- FATTO: `@openmeteo/weather-map-layer` è GPL-2.0 (file LICENSE; «or later» non dichiarato); `@openmeteo/file-reader` e `file-format-wasm` 0.1.0-alpha.1 dichiarano MIT (NOTICE.md dice GPL: da correggere).
- FATTO: la build dell'app include `lerc` (Apache-2.0, dipendenza di `geotiff`), caricato solo per TIFF LERC che l'app non usa. INTERPRETAZIONE (FSF): Apache-2.0 non è compatibile con GPL-2.0-only.
- FATTO: la build non ha un elenco delle licenze di terze parti; nei pezzi principali mancano quasi tutti gli avvisi di copyright (richiesti da MIT, BSD, OFL).
- AGGIORNAMENTO (2026-12-30): l'utente ha reso pubblico il repository; `lerc` e `web-worker` esclusi dalla build, `licenses.txt` generato, NOTICE.md corretto.
- DA CHIARIRE: tracce dei club (CC BY-ND) semplificate nelle tessere (tolleranza 1); licenza dei GPX di skitour.fr (ipotesi CC BY-SA); provenienza di alcune anteprime in `public/previews`.

## skitour.fr — licenza ricontrollata (2026-12-30)
- FATTO (https://skitour.fr/confidentialite, https://skitour.fr/api/): topoguida (contenuto collaborativo) CC BY-SA 4.0; uscite e foto CC BY-NC-ND 4.0. API aperta anche ad applicazioni commerciali, 1.000 richieste/24 h e 60/min, una chiave per applicazione; ogni pagina con i dati deve avere il link alla risorsa e citare l'autore. Nessuna regola su copie o cache.
- NON INDICATO in nessuna pagina letta: la licenza delle tracce GPX dei topo. Resta un'ipotesi che facciano parte della topoguida. Contatto: modulo https://skitour.fr/mailto.php?id=admin (non letto). RICHIESTA INVIATA dall'utente il 2026-12-30: conferma della licenza dei GPX dei topo e della copia semplificata (testo proposto: se la risposta è no, le tracce si tolgono). In attesa.
- Tracce dei club (CC BY-ND 4.0): valutazione dell'utente (2026-12-30) che la semplificazione per disegnarle non sia una modifica; non verificata con i titolari.

## Strava insieme ai file importati (2026-12-30)
- DECISIONE DELL'UTENTE: elenco unico, con la scelta delle fonti da mostrare. Nell'app le attività Strava restano in una copia e in strati separati (cache al più 7 giorni, non salvate con le aree offline); si uniscono solo le righe e i conteggi a schermo.
- NON CONFERMATO: se mostrarle insieme ad altre, anche nella heatmap, rientri nel divieto di combinare i dati (API Policy §5.4). Da chiedere a developers@strava.com se il sito fosse usato da altri.

## Carte meteo di avalanche.report / valanghe.report (guardate il 2026-12-30)
- FATTO (https://valanghe.report/weather/map/ in Chromium): neve fresca prevista SNOWGRID (GeoSphere Austria) a 6–72 h sull'Euregio; configurazione in `/zamg_meteo/overlays/<parametro>/config.json` (rispondono new-snow, snow-height, snow-line, wind, temp, gust); immagini GIF 1398×858 per istante (~21 KB), senza `Access-Control-Allow-Origin`. La mappa cita «© avalanche.report, CC BY 4.0».
- FATTO (https://valanghe.report/more/open-data, letta nel browser): CC BY 4.0 per bollettini, eventi valanghivi, blog, dati delle stazioni dei Servizi valanghe e foto con il loro copyright; icone dei problemi CC BY-ND 4.0. Le carte meteo non sono elencate e i «dati meteorologici di GeoSphere Austria» sono esclusi: le immagini SNOWGRID non sono coperte da questa licenza. Per riusarle valgono le condizioni di GeoSphere (il dataset SNOWGRID sul Data Hub è CC BY 4.0; NON CONFERMATO che le immagini della carta siano quel prodotto). Citazione dei bollettini: il servizio competente, link all'originale, licenza, modifiche indicate (la scheda dell'app lo fa già).

## GeoSphere Austria: SNOWGRID aperto (verificato 2026-12-30)
- FATTO (https://dataset.api.hub.geosphere.at/v1/datasets, Data Hub): l'unico SNOWGRID aperto legato all'attualità è `snowgrid_cl-v2-1d-1km` (CC BY 4.0): analisi giornaliera di altezza neve ed equivalente in acqua, 1 km, dal 1961 al giorno prima; nessuna previsione di neve fresca. (L'altro dataset, FuSE-AT, è di scenari climatici.)
- MISURATO: valori in Austria (Ötztal 0,8 m), nessun valore a Bolzano, Sella e Val di Cembra (`null`), Trento fuori dai limiti. Quindi non copre il Trentino-Alto Adige e non è il prodotto delle carte di valanghe.report.
- FATTO: previsioni aperte di GeoSphere (`nwp-v2-1h-1km`, AROME 1 km, 61 h, CC BY 4.0, con neve fresca e limite neve) rispondono anche a Trento. Usate nell'app tramite Open-Meteo (`data_spatial/geosphere_claef_austria`: corse ogni 3 h, 61 istanti; neve in acqua, quota neve, codice del tempo, CAPE, nubi basse; non zero termico né altezza della neve al suolo).
- MISURATO (corsa del 2026-12-30T15Z, ore 20 UTC, 5 punti): in Val Sarentino `weather_code` 66 (pioggia che gela) con temperatura a 2 m di 2,0 °C, mentre ICON 2I dava 51 (pioviggine) con 3,2 °C. Il codice del tempo di questo modello non è usato.

## Stazioni meteo in quota (verificato 2026-12-30, usate dallo strato «Stazioni»)
- MISURATO: `https://valanghe.report/eaws_weather_stations/linea.geojson` (1,8 MB, ~160 KB compresso, senza `Access-Control-Allow-Origin`): 1.891 stazioni con ultimo dato. LWD Bozen 98 (neve 25, temperatura 97, vento 85), LWD Tirol 140 (neve 66, temperatura 139, vento 77), Meteotrentino 113 senza valori nel file. Ogni voce può avere `operatorLicense` (Meteotrentino e ARPAV: CC BY 4.0); le stazioni dei Servizi valanghe sono CC BY 4.0 (pagina Open Data).
- MISURATO: `https://dati.meteotrentino.it/service.asmx/getListOfMeteoStations` e `getLastDataOfMeteoStation?codice=…` rispondono senza chiave con `Access-Control-Allow-Origin: *` (XML). Licenza CC BY 4.0 come dichiarata nel file di valanghe.report; NON VERIFICATA sul sito di Meteotrentino.
- NON USARE gli indirizzi `GetSmetData` con `token` presenti nel file: è la chiave dell'accordo Euregio, non nostra.

## Open-Meteo, modello della scelta automatica (2026-12-31)
- MISURATO a Trento (46,07 N 11,12 E, quota 200 m), confrontando temperatura e vento orari di `/v1/forecast` senza `models` con quelli dei singoli modelli: coincide con `icon_seamless` (DWD) per 7 giorni; `icon_d2` nei primi tre, `icon_eu` nei due seguenti, `icon_global` negli ultimi. La risposta non nomina il modello; altrove non misurato.

## Richieste per server con più fonti sovrapposte (misurato 2026-12-09)
Chromium senza interfaccia, server di sviluppo senza chiave Esri, 1400×900, 20 s per vista, richieste contate per server. Fatti misurati; i numeri cambiano con la rete e la cache.

| Vista | Prima | Con la cascata |
|---|---|---|
| "Migliore per zona", Trento z14 | AGEA 2023 34, AGEA 2024 34, EOX 33 | AGEA 2023 36, AGEA 2024 1 (con il 2023 sopra) |
| "Migliore per zona", Val Gardena z14 | Bolzano 36, EOX 35, AGEA 2023 35, AGEA 2024 35, basemap.at 35 | Bolzano 47 |
| "Migliore per zona", Val Gardena z13,5 inclinata | AGEA 150, Bolzano 75, basemap.at 74, EOX 72 | Bolzano 77, basemap.at 1, AGEA 2024 1 |
| "Trentino 2015", Trento z14 | proxy PAT 50, EOX 30 | proxy PAT 56 |
| Terreno HD, Trento z14 (`tiles.mapterhorn.com`) | 17 | 1 |
| Terreno HD, Val Gardena inclinata (`tiles.mapterhorn.com`) | 33 | 11 |

Fatti sulle risposte usati dalla cascata: AGEA risponde JPEG dentro la copertura e PNG trasparente fuori (verificato 2026-12-06); il WMS PAT fuori provincia dà bianco opaco, reso trasparente dal filtro (tessera 12/2178/1448: 64.493 pixel bianchi su 65.536). Ordine degli anni AGEA: con il 2024 sopra, a Trento si chiedevano entrambi (31 + 31); con il 2023 sopra, Trento z14 AGEA 2023 36 e AGEA 2024 1, mentre a Verona z14 (Veneto, solo 2024) AGEA 2024 36 e AGEA 2023 35.

## Risposte 404 delle fonti (misurato 2026-12-09)
- AGEA `ImageServer/tile`: metadati `?f=json` con `maxScale` 2256,99 (= z18), `pixelSizeX` 0,2. z19 = 404 (HTML) e z18 = 200 in 9 punti su 9 per il 2023 e il 2024 (Trento, Bolzano, Udine, Venezia, Verona, Milano, Aosta, Torino, Belluno); fuori dalle regioni del suo anno z18 dà PNG trasparente (876 byte), ad Aosta e Torino il 2023 dà 404 anche a z18. FATTO.
- IGN `ORTHOIMAGERY.ORTHOPHOTOS` a Zermatt (fuori dalla Francia, dentro il riquadro): z9–z12 JPEG 200, z13–z16 404. FATTO; conferma il commento del catalogo (satellitare fino a z12) e il `minzoom` 13.
- Mapterhorn `tiles.mapterhorn.com`, livelli presenti per punto: Trento (ittrentino 5 m) e Sondrio (itlombardia 5 m) fino a z14; Bolzano (2,5 m), Aosta (2 m) e Belluno (tinitaly 10 m secondo il nostro elenco) fino a z15; Innsbruck fino a z16; Zermatt e Chamonix almeno fino a z17. FATTO. Il livello massimo non segue il passo dichiarato in `attribution.json` (Belluno), quindi non lo si può prevedere da lì: IPOTESI che dipenda da altre sorgenti presenti nella tessera.
- Esri World Imagery: livello massimo variabile per zona. Al punto −4,01° 31,10° (Marocco) z18 = 200 e z19 = 404, misurato dal browser (zoom 16–19, richieste per livello). FATTO per quel punto; altrove non misurato.
- Richieste 404 per vista (Chromium, 20 s, "Migliore per zona"), sito pubblicato prima della modifica → sviluppo con controllo a monte: Zermatt z15 IGN 39/39 → 3/5, AGEA 2023 39/39 → 3/3; Trento z16 nessuna → nessuna; Verona z16 Mapterhorn 6/9 → 6/9.

## Uso pubblico: condizioni dei servizi (verificato 2026-12-09)
Letto sulle pagine ufficiali (citazioni brevi; testo in inglese o tedesco dove indicato). Sintesi e conseguenze in PROJECT.md, "Uso pubblico".

| Servizio | Fatti e ipotesi |
|---|---|
| Strava API | FATTO (https://developers.strava.com/docs/getting-started/, /docs/rate-limits/, https://www.strava.com/legal/api, https://www.strava.com/legal/api_policy in vigore dal 2026-06-01): app nuove "single-player"; dopo l'upgrade capacità 10 atleti, oltre "you won't be able to authenticate any additional athletes" senza revisione, non garantita né con tempi (Policy 3.6); livelli Standard (10 o 9.999 utenti) ed Extended (≥10.000, caso per caso); limiti 200/15 min e 2.000/giorno (400/4.000 dopo l'upgrade). "You may not display or disclose Strava Data related to other users" (2.3); cache ≤ 7 giorni (6.2); cancellazioni entro 48 h (6.3) e su richiesta entro 30 giorni (7.4); informativa GDPR (7.3); vietati IA (5.3), analisi aggregate (5.4), pubblicità (5.9), costi per gli utenti (5.8), condivisione dei token e proxy che riespongono l'API (5.16). Marchio: "View on Strava", "Powered by Strava". IPOTESI: nessuna eccezione per app gratuite; non chiaro se gli utenti finali del livello Standard debbano avere un abbonamento. |
| Copernicus CDSE | FATTO (https://documentation.dataspace.copernicus.eu/Quotas.html): utenti "Copernicus General", Sentinel Hub: 10.000 richieste e 10.000 PU al mese, 300 al minuto, 10 client OAuth; quote mensili per account. FATTO (https://dataspace.copernicus.eu/terms-and-conditions): dati Sentinel "free, full and open" secondo il Legal Notice (non letto); §9 vieta di aggirare i limiti "by creating multiple user accounts"; §7 servizio senza garanzie. IPOTESI: servire molti utenti da un solo account non è vietato esplicitamente; la quota è il limite reale. Sezione FAQ "se si esaurisce la quota" non letta. |
| EOX Sentinel-2 cloudless | FATTO (https://cloudless.eox.at/license-non-commercial, /documentation/license): 2016 CC BY 4.0; 2018–2025 CC BY-NC-SA 4.0; "free to use for non-commercial purposes, provided appropriate attribution is given", attribuzione visibile sulla mappa con i link; uso diretto dei WMTS/WMS ammesso; sublicenza e rivendita no. 2026 non indicato. Nessun limite di richieste dichiarato. |
| Esri (Location Platform) | FATTO (https://location.arcgis.com/pricing/, /help/billing/): 2 milioni di tessere al mese gratis, poi 0,15 $ ogni 1.000; il pagamento a consumo è spento di default e richiede una carta; senza, si usano solo i servizi con soglia gratuita non esaurita; le tessere in cache nel browser non contano. Pagine developers.arcgis.com su distribuzione e attribuzione vuote (JavaScript). Termini di prodotto e attribuzioni (esri.com/legal) non letti. |
| Cloudflare | FATTO (https://developers.cloudflare.com/workers/platform/limits/, /pricing/, /r2/pricing/, /workers/runtime-apis/cache/): Worker gratuito 100.000 richieste al giorno ("Error 1027" oltre), 10 ms di CPU per richiesta (le attese di rete non contano), 50 sottorichieste; R2 gratis 10 GB-mese, 1 M operazioni classe A e 10 M classe B al mese, uscita gratuita; prezzo R2 da 0,015 a 0,0185 $/GB-mese dal 2027. La cache "functional" è documentata per domini propri, non per workers.dev. MISURATO (2026-12-09, `/c2c/routes/<id>/outings` su workers.dev): prima chiamata 0,22–0,26 s, successive 0,05–0,09 s su 3 itinerari → la cache risponde, almeno nello stesso data center. |
| GitHub Pages | FATTO (https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits): sito ≤ 1 GB, banda indicativa 100 GB al mese, non per attività commerciali o SaaS. |
| Photon | FATTO (https://photon.komoot.io, README komoot/photon): "please be fair - extensive usage will be throttled"; server dimostrativo "okay … in projects where you have very occasional searches … For anything else, please set up your own instance". |
| Nominatim | FATTO (https://operations.osmfoundation.org/policies/nominatim/): ≤ 1 richiesta/s per applicazione (tutti gli utenti insieme), User-Agent o Referer identificativo, attribuzione, autocompletamento vietato, uso diretto dagli utenti ok "provided that your number of users is moderate", cache e proxy consigliati. |
| OpenFreeMap | FATTO (https://openfreemap.org, /tos/): uso commerciale ammesso, nessun limite di visualizzazioni, niente chiavi; raccolta automatica vietata salvo download offline avviati dall'utente ≤ 3.000 tessere e 50 MB ciascuno, ≤ 4 richieste in parallelo, User-Agent unico. Applicato il 2026-12-09 in `src/offline/tiles.ts` (`HOST_LIMITS`) e `download.ts`; prima erano fino a 20.000 tessere e 6 richieste in parallelo. |
| Mapterhorn | FATTO (https://mapterhorn.com/faq): nessuna licenza propria sull'insieme, fonti "similar to CC-BY or … less restrictive" (obiettivo), cache e offline ammessi, "Currently it does not have rate-limiting", attribuzione delle fonti richiesta. |
| basemap.at, swisstopo | FATTO (https://basemap.at): CC BY 4.0, "Datenquelle: basemap.at", uso privato e commerciale gratuito. FATTO (https://www.geo.admin.ch/en/general-terms-of-use-fsdi): gratuito con fair use; "web applications with an average of 20,000 users per day … corresponds to fair use"; oltre, avvisare prima info@geo.admin.ch; "© Data: swisstopo". |
| Trento e Bolzano | FATTO (https://dati.trentino.it/dataset/lidar-rilievo-2006-2007-2008-link-al-servizio-di-download): LiDAR PAT CC BY 4.0. FATTO (https://data.civis.bz.it/dataset/ortofoto-2023, …/ortofoto-2020): campo licenza "CCZero" ma testo "Creative Commons BY 4.0": si attribuisce comunque. Condizioni dei servizi WMS/WMTS/WCS (proxy, cache, limiti) non trovate: siti solo JavaScript. Contatti sulle schede: serv.geologico (TN), cartografia (BZ). |
| OpenStreetMap / Geofabrik | FATTO (https://www.geofabrik.de/data/download.html, https://www.openstreetmap.org/copyright): ODbL 1.0, attribuzione e "make clear that the data is available under the Open Database License"; i database derivati restano ODbL. IPOTESI: l'archivio `osm-trails.pmtiles` è un database derivato, quindi va offerto con ODbL. |

## Uscite dei partner Camptocamp (verificato 2026-12-09)
Camptocamp raccoglie le uscite di siti partner e le espone su `GET https://api.camptocamp.org/partner-outings` (documentazione: https://github.com/c2corg/v6_api/blob/master/docs/partner-outings.md, codice AGPL).

- FATTO (documentazione): raccolta ogni 15 minuti, dati tenuti senza scadenza; i testi si salvano ma non si servono; l'API dà titolo, data, autore, regione, posizione, link e credito del sito; GPX solo per gulliver e skitour, con licenza dichiarata CC BY-NC-ND. Le note di produzione chiedono di avere prima l'accordo dei partner ("switch a source off in production while its agreement is missing"); per gulliver "allow reuse only with prior permission: ask before enabling it"; per skitourenportal e on-ice "ask the site before enabling it".
- FATTO (API, 2026-12-09): fonti attive tranne on-ice (`failing`); 12 uscite in un riquadro di prova (gulliver 7, gipfelbuch 3, on-ice 1, c2c 1).
- Condizioni dei partner, dalle loro pagine:
  - skitour.fr (https://skitour.fr/api/): topo CC BY-SA 4.0, uscite, testi e foto CC BY-NC-ND 4.0; API aperta anche a uso commerciale, una chiave per applicazione, 1000 richieste ogni 24 h e 60 al minuto; ogni pagina con i dati deve linkare la risorsa (o l'indice per dati compilati) e citare l'autore; foto fuori contesto solo con il permesso dell'autore.
  - gulliver.it (/contributi-e-proprieta/): "Il materiale presente sul sito potrà essere utilizzato solo previa autorizzazione". Nessuna licenza CC trovata: la CC BY-NC-ND della documentazione c2c non è confermata da gulliver.
  - gipfelbuch.ch (/rechtliches): contenuti protetti, nessun riuso senza consenso esplicito di Bergportal.
  - bivouak.net (CGU): CC BY-NC-SA di default, ma lo stesso capitolo cita anche CC BY-NC-ND (incoerente).
  - skitourenportal.eu (/informationen): foto dei fotografi, riuso solo per i servizi valanghe; nessuna condizione per i resoconti.
  - on-ice.it: forum chiuso; privacy e FAQ parlano solo di cookie e phpBB, nessuna licenza dei contenuti.
- IPOTESI: che c2c abbia gli accordi con i partner attivi non risulta da fonti pubbliche; anche se ci fossero, valgono per c2c, non per chi rilancia i dati. Conseguenza: `/partner-outings` non si usa; di skitour.fr si usa direttamente l'API (sotto).

## skitour.fr — API e tracce dei topo (verificato 2026-12-09)
- FATTO (https://skitour.fr/api/): chiave nell'intestazione `cle`, dalla pagina del profilo (creata dall'utente, in `.env.local` come `SKITOUR_API_KEY`, mai nel bundle). Endpoint `massifs`, `sommets`, `departs`, `refuges`, `topos` (parametri m, ll, s, d, r), `topo/{id}`, `sorties`, `sortie/{id}`, `conditions`. robots.txt vieta solo `/membres/`.
- MISURATO: `topos?m=<id>` restituisce tutti i topo del massiccio in una risposta (307 per Bornes - Aravis; `p=2` ripete la lista), il limite di 100 vale solo senza parametri. `topos?ll=` restituisce pochissimo (0 vicino a Trento, 1 vicino al Sella); `sorties?ll=…&g=1` ha risposto 500. Risposte lente: 195 elenchi in ~15 min.
- MISURATO: 210 massicci (Francia, Svizzera, Italia, Spagna, Norvegia, Balcani…), 8082 topo unici, 922 con traccia GPX (`gpx` ≠ '0' nell'elenco). Nell'elenco `gpx` è un id (sembra l'autore della traccia); nel dettaglio è il percorso `/topos/gpx/<id topo>.gpx`, che si scarica dal sito senza chiave (fuori dalla quota dell'API).
- MISURATO: un GPX di prova (topo 8867, Medalges) pesa 2,36 MB per 8516 punti: registrazione grezza di un orologio con tempi e dati dei sensori.
- IPOTESI: le tracce GPX dei topo sono parte del topo-guida collaborativo, quindi CC BY-SA 4.0 come il resto del topo; la pagina dell'API non nomina i GPX.

## Sentieri OSM e Camptocamp su tutte le Alpi e Lyngen (verificato 2026-12-09)
Scarichi autorizzati dall'utente il 2026-12-09 ("le circa 2.500 richieste a Camptocamp; il download di vari GB da Geofabrik; richieste a Overpass per Lyngen").
- FATTO: `https://download.geofabrik.de/europe/alps-latest.osm.pbf` (l'indirizzo senza `alps/` risponde 301 verso `europe/alps/…`; con `curl -L`), 2.345.004.602 byte, MD5 `8659833a711847b2a98bd8a9882050f8` verificato con il file `.md5` di Geofabrik. Confine `europe/alps.poly`: un anello di 91 punti, 4,84–16,76 E, 42,70–48,40 N. ODbL 1.0.
- FATTO: Overpass (`https://overpass-api.de/api/interpreter`), una richiesta: vie `highway` path/footway/track/bridleway/steps/via_ferrata/cycleway, vie `piste:type`, relazioni `route`/`superroute` hiking/foot/mtb/bicycle/ski/piste nel riquadro 69,2–70,1 N, 19,3–20,9 E, con membri e nodi. Risposta 15,8 MB (XML, 3.417 vie, 10 relazioni), base dati del 2026-12-09T17:25Z. I membri delle relazioni portano anche vie lontane (fino a 68,4 N): tenute solo le linee con un punto nel riquadro (2.646 di 3.570).
- MISURATO: estrazione delle Alpi in 2 min 43 s, 4,7 GB di RAM; 74.714 percorsi escursionistici, 4.936 MTB, 3.916 ciclabili, 4.635 di sci. Insieme a Lyngen: 3.681.071 tratti di sentiero e 76.445 di pista (file GeoJSON a righe di 1,77 GB).
- MISURATO: archivio a blocchi z8 (41 blocchi, 1 min 44 s, 3,3 GB di RAM; il Nord-Est in un solo indice ne chiedeva 24): con z14 e tessere non compresse 517 MiB; con gzip 356 MiB; fino a z13 con gzip 229,5 MiB (240.624.027 byte, 28.379 tessere). wrangler carica al massimo 300 MiB per file: scelto z13 (MapLibre ingrandisce; griglia ~0,8 m a 46° N, semplificazione ~2,5 m). Prova sul Nord-Est: stesso numero di tessere (29.869) del vecchio costruttore in un solo indice.
- FATTO: Camptocamp, `GET /routes?act=skitouring&bbox=…` sul riquadro 5,0–16,5 E, 43,7–48,3 N in 8 fasce di 1,5° di longitudine (l'API non va oltre 10.000 risultati con `offset`; la fascia più piena ne ha 7.872) e su Lyngen: 15.795 itinerari distinti (Lyngen 92), 162 richieste di elenco; 3.469 con traccia, una richiesta `/routes/{id}` ciascuno, pausa 1,5 s, ~4 s a richiesta. Totale ~3.630 richieste, più delle ~2.500 stimate prima (la stima contava 1 traccia su 6 come nel Trentino-Alto Adige; sulle Alpi è 1 su 4,6).
- MISURATO: archivio Camptocamp intermedio (tutti gli itinerari, 1.190 tracce scaricate a metà dello scarico): 16.082 tessere, 11,9 MiB. Archivio completo (scarico finito senza errori, 3.469 tracce): 19.836 tessere, 17,3 MiB, caricato su R2 il 2026-12-09 dopo la correzione del service worker (CHANGELOG, "Corretto").
- FATTO: le tessere vettoriali ora sono gzip (intestazione PMTiles `tile_compression` 2); la libreria `pmtiles` del browser le decomprime. Verificato in Chromium a Chamonix, sulla Sella e a Lyngen.

## Non ancora verificato
TopoAlpin (benchmark, a parte l'uso di AGEA), mesi di volo AGEA, scaricamento del DTM 5 m del Veneto, DTM PAT 0,5 m oltre l'area di prova e al confine con l'Alto Adige, testo legale della licenza Copernicus sul CDSE, PU effettive per tessera, fonti Veneto, swisstopo/BEV, Cesium su GPU reale (frame/s, memoria GPU).

## Esri Wayback: versioni e date delle immagini (scansione 2026-12-13)

| Voce | Stato |
|---|---|
| Elenco versioni | FATTO: `https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json` (pubblico, senza chiave): 199 versioni da 2014-02-20 a 2026-11-18; ognuna ha `itemURL` (tessere WMTS `…/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/<id>/{level}/{row}/{col}`) e `metadataLayerUrl`. |
| Date delle immagini | FATTO: identify sul livello di metadati «30cm» (layer 4) di ogni versione, tre punti. Monte Stivo: SRC_DATE 2014-03-13 (WV02 0,5 m) nelle versioni 2016-10-25…2018-01-08, 2015-10-20 (2018-01…2019-10), 2018-06-19 (WV04 0,31 m), 2019-06-14 (GE01 0,46 m), 2021-06-13, 2022-06-12 (WV02, dal 2023-03 a oggi). Sella: 2012-09-14, 2016-06-23, 2021-09-01, 2022-07-09, 2025-10-13 (LG02 0,34 m, dal 2026-03-26). Bolzano: 2011-09-14, 2015-06-30, 2018-06-26, 2022-06-12, 2025-05-19 (WV03 0,31 m). Le versioni 2014-02…2016-10 non hanno metadati nel punto; 7–9 richieste per punto sono andate in timeout. |
| Inverno | FATTO: l'unica data invernale/primaverile precoce trovata è 2014-03-13 sul Monte Stivo (WV02, 0,5 m; presenza di neve NON verificata a vista). Su Sella e Bolzano nessuna data fuori da giugno–ottobre. |
| Limiti | IPOTESI: altri livelli di metadati (risoluzioni diverse) possono avere altre fonti; solo il livello 30 cm è stato letto. NON VERIFICATO: licenza e condizioni d'uso di Wayback in un'app di terzi, e se le tessere si caricano senza token. |

### Wayback: licenza e accesso (verifica 2026-12-13)

| Voce | Stato |
|---|---|
| Licenza | FATTO (scheda pubblica `https://www.arcgis.com/sharing/rest/content/items/83b1b21c156f4c62a6dc0d90b088879c?f=json`, `access: public`): «This work is licensed under the Esri Master License Agreement.» con rinvii a «View Summary» e «View Terms of Use» (pagine non lette: l'agente web non le ha rese leggibili). |
| Offline | FATTO (stessa scheda): «This layer is not intended to be used to export tiles for offline.» → niente salvataggio delle tessere Wayback nella cache offline né nel download di zona, come per Esri World Imagery. |
| Attribuzione | FATTO (campo `accessInformation`): «Esri, Vantor, Earthstar Geographics, and the GIS User Community». |
| Accesso | FATTO (curl, 2026-12-13): le tessere `wayback.maptiles.arcgis.com/.../tile/<id>/14/5834/8690` rispondono 200 `image/jpeg` senza chiave né token, `Access-Control-Allow-Origin: *`, `Cache-Control: max-age=86400` (redirect 301 verso la forma canonica). |
| NON VERIFICATO | Testo del Master License Agreement e del «Terms of Use» sull'uso in un'app di terzi (anche personale e non commerciale): né E204 né E300 (letti in PDF) nominano Wayback. Uso pubblico senza accordo con Esri: da considerare finché non è chiarito; non è un via libera. |

### Wayback: immagini invernali nelle Alpi (scansione 2026-12-13)

Metodo: identify sul livello di metadati «30cm» di 28 punti alpini (Trentino-Alto Adige più Valle d'Aosta, Svizzera, Tirolo, Slovenia, Baviera) su 29 versioni campionate (una ogni 7 delle 199, più l'ultima); 840 richieste, 2 in errore. Ogni data è una `SRC_DATE`; il campionamento può perdere date presenti solo in altre versioni. Le date invernali/primaverili (novembre–aprile) trovate:

| Zona | Data immagine | Fonte | Risoluzione | Neve vista a occhio (tessera z15, 2026-12-13) |
|---|---|---|---|---|
| Brenta | 2009-03-17 | GeoEye-1 | 0,46 m | FATTO: neve estesa, ombre lunghe |
| Adamello | 2009-03-17; 2017-04-22 | GE01; WV02 | 0,46; 0,5 m | 2017-04-22: neve estesa, sovraesposta (bianco saturo) |
| Monte Baldo e Rovereto | 2014-03-13 | WV02 | 0,5 m | FATTO: neve a chiazze nel bosco |
| Lagorai | 2016-12-21 | WV02 | 0,5 m | FATTO: nessuna neve visibile nella tessera provata |
| Gran Paradiso | 2014-03-05 | WV02 | 0,5 m | NON guardata |
| Monte Bianco | 2025-03-05 | LG02 | 0,34 m | NON guardata (nota anche da 2026-12-07) |
| Cortina | 2017-11-03 | WV02 | 0,5 m | NON guardata |
| Bernina, Engadina | 2011-11-14, 2012-11-09 | GE01, WV02 | 0,46–0,5 m | NON guardate |
| Garmisch | 2022-04-01 | DOP40 (ortofoto ufficiale bavarese) | 0,4 m | NON guardata |
| Cervino, Bernina, Engadina | 2009–2011-01-15 | fonte «5704003247» | 0,5 m | IPOTESI: date di gennaio uguali per più zone, forse nominali; da non fidarsi senza vedere |

Versioni Wayback che mostrano le tessere guardate (id nell'elenco): Brenta e Monte Baldo in «Wayback 2016-12-07», Adamello in «Wayback 2020-01-08», Lagorai in «Wayback 2020-11-18». Nessuna zona di Alto Adige (Sella, Bolzano, Sciliar, Tre Cime, Venosta, Passiria, Vipiteno, Valle Aurina, Pusteria) ha date invernali; Valle Aurina 2021-10-22 e Cortina/Pusteria sono autunno inoltrato, non guardate.

### Wayback: termini d'uso letti (2026-12-13)

Fonte: «Frequently asked questions about items owned by Esri in ArcGIS Online» (`https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf`, aggiornato 2025-04-21), il «View Summary» collegato dalla scheda Wayback. Il «View Terms of Use» rinvia alla pagina dei Master Agreements (E204, di norma da firmare), non letto per intero.

| Voce | Stato |
|---|---|
| Chiave | FATTO: Wayback non vuole chiave né token (tessere 200 senza). La chiave Esri dell'utente (World Imagery su `ibasemaps-api.arcgis.com`) non serve e non verrebbe usata. |
| Condizioni | FATTO (citazione): «Use items owned by Esri in ArcGIS Online in conjunction with Esri software or an ArcGIS Online subscription»; «Use with Esri software and comply with its terms of use. If you do not have Esri software, you must purchase an ArcGIS Online subscription.» Attribuzione a Esri e ai fornitori. |
| Divieti | FATTO (citazione): «Systematically harvest basemap tiles through any method other than using Esri Content Packages»; «Redistribute basemap tiles»; «Download, redistribute or self-host any content hosted by Esri»; «Use content from ArcGIS Living Atlas for commercial use in your application or product». Offline: solo con Esri Content Packages. |
| Piano ArcGIS Location Platform | Il riassunto rinvia alle «ArcGIS Location Platform FAQ» (non lette); si applica ai servizi di mappa di base con chiave, non risulta che comprenda Wayback. |
| Conclusione | IPOTESI, non via libera: un set Wayback in MapLibre, senza software Esri né abbonamento ArcGIS Online, non rientra chiaramente nell'uso consentito; il sito è pubblico (GitHub Pages), quindi «uso esterno». Uso personale e non commerciale probabilmente tollerato di fatto, ma non scritto. |

Repository ufficiali (letti via `gh api`, 2026-12-14): `Esri/wayback` (app, Apache-2.0, ultimo push 2026-12-07) ed `Esri/wayback-core` (libreria `@esri/wayback-core`: elenco versioni, versioni con modifiche locali, metadati; Apache-2.0). FATTO (sezione «Licensing» di entrambi i README): Apache-2.0 vale per il **software**; «The imagery presented in the Wayback Archive is subject to the terms and conditions set forth in the Esri Master Agreement or Terms of Use» (rinvio alla scheda World Imagery `10df2279f9684e4a9f6a7f08febac2a9`). Quindi la licenza open source non estende l'uso alle immagini; wayback-core è però il modo previsto da Esri per integrare Wayback in app proprie (l'app ufficiale richiede un `APP_ID` OAuth solo per la propria interfaccia). La conclusione sui termini resta quella sopra (IPOTESI, non via libera).

Master Agreement E204 (letto per intero in testo, `https://www.esri.com/content/dam/esrisites/en-us/media/legal/ma-full/ma-full.pdf`, «Revised August 14, 2026»; scaricato da un link condiviso dall'utente). FATTO: non nomina Wayback, Living Atlas né World Imagery. Clausole che contano (citazioni): 3.2a «Unless otherwise authorized in writing, Customer may only use Data with the Products for which Esri has provided the Data»; 3.2c «Customer may not otherwise scrape, download, or store Data» salvo Esri Content Packages per SDK Esri e ArcGIS Desktop/Pro; 3.3a «Customer may not … use Data in any unauthorized service or product, or offer Data through or on behalf of any third party»; 2.6 (Value-Added Applications): accesso ai servizi tramite credenziali dell'account (le chiavi dell'app si possono incorporare solo per contenuti pubblicati per l'accesso anonimo). L'accordo vale per chi ha software o abbonamenti Esri. IPOTESI di lettura: un'app MapLibre non è un «Product» Esri, quindi per Wayback (senza chiave né abbonamento) non c'è un'autorizzazione scritta; la liceità di World Imagery con la chiave Location Platform dipende invece dai termini specifici di quel servizio (già registrati sopra), non da questo accordo.

Scheda «World Imagery (for Export)» (`https://www.arcgis.com/sharing/rest/content/items/226d23f076da478bba4589e7eae95952`, tipo Map Service, proprietario esri, pubblica; letta 2026-12-14). FATTO (citazioni): «This layer is designed to support exporting small volumes of basemap tiles for offline use»; «This layer is not intended to be used to display live map tiles for use in a web map or web mapping application»; «intended to support export of basemap tiles for offline use in ArcGIS applications and other applications built with an ArcGIS Runtime SDK»; fino a 150.000 tessere per richiesta; servizio su `tiledbasemaps.arcgis.com` con l'operazione Export Tiles; richiede un abbonamento organizzativo ArcGIS Online o un account ArcGIS Developer (gratuito, non consuma crediti) e si accede con login o con le credenziali di un'applicazione registrata. Licenza: Esri Master License Agreement. CONSEGUENZA: è il canale previsto da Esri per l'offline, ma solo per app ArcGIS/Runtime SDK; non per una web app MapLibre. Il nostro divieto di salvare le tessere Esri offline resta. IPOTESI: un export manuale per uso personale in ArcGIS Pro sarebbe lecito con l'account Developer, ma non è integrabile nell'app.

### Wayback: scansione dell'intera regione per data (2026-12-14)

Metodo FATTO: una richiesta `query` per versione e per livello di metadati (4 = «30cm», 5 = «60cm») con riquadro 10,3–12,6 E, 45,7–47,2 N (Trentino-Alto Adige e dintorni), `returnGeometry=false`; 199 versioni × 2 livelli = 398 richieste (1 fallita, 16 oltre il limite di 2.000 record: conteggi per data approssimati). Risultato: 652 combinazioni data/fonte distinte, **69 con data tra novembre e aprile**. Esempi (data, fonte, risoluzione, n. di poligoni nel riquadro): 2022-03-03 WV02 0,5 m (10); 2017-04-22 WV02 (12); 2012-03-29 WV02 (13); 2015-03-18 GE01 0,46 m (11); 2017-02-22 WV03 0,31 m (8); 2021-03-09 WV03 0,31 m (6); 2020-02-21 GE01 (8); 2025-02-20 WV03 0,31 m e LG01 0,34 m (6 e 2); 2014-03-13 WV02 (8); 2018-01-15 Orthofoto Tirol 0,2 m (6); 2011-03-11 QB02 0,6 m (12). LIMITE: la data dice quando è stata scattata l'immagine, non che ci fosse neve (2016-12-21 a Lagorai: nessuna neve). Da fare: contorni reali dei poligoni (`returnExtentOnly`/geometria) e controllo a vista della neve per ogni candidata.

### Buco nel LiDAR PAT attorno a Piz Galin (verifica 2026-12-14)

FATTO (HEAD sui fogli ASCII `https://siatservices.provincia.tn.it/stemdata/2014_lidar_{dtm,dsmfirst}_asc/5hEEEENNNNN_{DTM,DSMFirst}.asc`, foglio 500 m, nome dalle coordinate UTM 32N calcolate con le formule standard): il foglio di Piz Galin (E 651473, N 5115663) `5h651051155_*` risponde **404 sia per DTM sia per DSM First**, come i fogli del Sasso di San Giovanni (`5h650051160`) e del Passo Daone (`5h650051180`); Andalo (`5h654051145`) e Cima Tosa (`5h644051140`) rispondono 200 (8,0 MB). Una mappa a passo 1 km di 14 × 14 km mostra una fascia senza fogli larga circa 4–5 km che attraversa il gruppo, da nord fino a sud di Piz Galin (a sud-ovest i 404 sono anche fuori provincia). Coerente con la copertura di Mapterhorn (`ittrentino` assente negli stessi punti) e con il caso Vajolet. Quindi il dato manca alla fonte: non è un errore del nostro archivio. Ripiego attuale: TINITALY 10 m (poi Copernicus GLO-30). NON verificato: il motivo (area esclusa dal rilievo 2014/2018) né un'altra fonte pubblica ad alta risoluzione per quella fascia: il WMS PST-A «Area Dolomitica» ha restituito immagini vuote nei punti provati, comprese zone coperte.

## Friuli-Venezia Giulia (verificato 2026-12-14)

Fatti:
- WMS IRDAT `https://irdat-ortofoto.regione.fvg.it/geoserver/ortofoto/ows` (GetCapabilities OK; Fees/AccessConstraints NONE): layer `trueorto_FVG_1720` (True ortofoto 2017-2020), `ortofoto2012` (20 cm), `Hillshade`, CTRN, DBT. GetMap EPSG:3857 256 px JPEG funziona (Tolmezzo, Pontebba, Trieste). Nessun `Access-Control-Allow-Origin`: dal browser serve un proxy (Worker come per la PAT).
- Licenza della true ortofoto 2017-2020 nei metadati (dati.gov.it / geodati.gov.it): CC BY 4.0; la regola generale del catalogo IRDAT è IODL 2.0. Da riconfermare sulla scheda IRDAT prima di pubblicare.
- LiDAR 2017-2020 (DTM/DSM 0,5 m): sul servizio WMS compaiono solo i quadri d'unione `QU_DTM_LIDAR_FVG` e `QU_LAS_LIDAR_FVG`, non il raster. I file si ordinano dalla piattaforma Eagle.fvg (conferma via mail): nessun servizio tile/WCS trovato. Non integrabile senza scaricare blocchi di dati (serve autorizzazione).

Implementato 2026-12-14: fonte `fvg-2020` con Worker `/fvg/wms`; fuori dal Friuli il WMS risponde nero piatto opaco (misurato a Vittorio Veneto: tessera tutta 0,0,0; con png8, BGCOLOR e layer 2012 uguale) e il client lo toglie. Misurato in Chromium: 29 richieste a Tolmezzo, nessuna in errore; sul confine la maschera funziona (resta nero un lago, probabilmente Sauris, che l'ortofoto rende nero piatto).

Ipotesi (superata): tramite un Worker proxy la true ortofoto si potrebbe aggiungere come set «Ortofoto FVG»; per il rilievo resterebbe Mapterhorn/Copernicus.

## Creste e salite famose (verificato 2026-12-14, Overpass)

Fatti:
- OSM ha `natural=arete`/`natural=ridge` ma con nomi solo in alcune zone: sull'Everest ci sono Nordostgrat/Southeast Ridge/North-Northwest Ridge (nomi `name:en`/`name:de`), sull'Ortles pochissime (Rocca delle Lame, Catena rossa; molte senza nome). Alcuni way hanno tag sbagliati (boundary administrative).
- Le salite alpinistiche non sono quasi mai relazioni `route=mountaineering` complete; le linee famose richiederebbero Camptocamp/Wikidata o tracciamento manuale.
- Overpass pubblico: 502 sotto carico, non adatto a richieste dal client; servirebbe un estratto preelaborato (licenza ODbL, attribuzione OSM).

Misurato 2026-12-14 sull'estratto Geofabrik `europe/alps` (2,3 GB, scaricato il 2026-12-09): 2.212 creste con nome (Hörnligrat, Zmuttgrat, Liongrat, Biancograt ciascuna una volta), 15.082 senza nome, 47 con tag di confine; zero relazioni `route=mountaineering`/`alpine`. Copertura dei nomi molto disomogenea (più fitta in Austria e Svizzera tedesca, "grat"/"cresta"/"arête").

## Camptocamp: alpinismo (misurato 2026-12-14)

Elenco `GET /routes?act=mountain_climbing&bbox=…` su 9 riquadri (Alpi a fasce e Lyngen): 3.902 itinerari distinti, 858 con `has_geom_detail` (22 %), una richiesta di dettaglio ciascuno con pausa di 1,5 s. Riquadro di prova del Monte Bianco: 539 itinerari, 79 con traccia; le vie classiche per lo più solo come punto. Le uscite non hanno il legame con l'itinerario nell'elenco: per sapere in anticipo quali itinerari hanno uscite con traccia servirebbe una richiesta per itinerario (circa 19.600 su scialpinismo e alpinismo, non fatte). Licenze come per lo scialpinismo (CC BY-SA 3.0, coordinate anche ODbL).

## Mesh fotogrammetriche e 3D Tiles gratuiti nelle Alpi (ricerca 2026-12-14)

Ricerca di sola lettura (una richiesta HTTP leggera a un `tileset.json`, nessun download). **Conclusione: per il Trentino-Alto Adige non risulta nessuna mesh fotogrammetrica né 3D Tiles pubblici con licenza chiara.**

Fatti verificati:
- **swisstopo, 3D Tiles** (`https://docs.geo.admin.ch/visualize-data/3d-tiles.html`): layer `ch.swisstopo.swissbuildings3d.3d` (edifici, b3dm), `ch.swisstopo.swisstlm3d.3d` (ponti, funivie, altri edifici), `ch.swisstopo.vegetation.3d`, `ch.swisstopo.swissnames3d.3d` (etichette). Nessun terreno né mesh texturizzata. Prova del 2026-12-14 su `https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json`: risposta 206, 3D Tiles 1.1, `access-control-allow-origin: *`, nessuna chiave. swissBUILDINGS3D 3.0 è ancora «Beta».
- **Google Photorealistic 3D Tiles**: servono account con fatturazione e chiave per ogni richiesta; la policy vieta prefetch, cache e uso offline. Incompatibile con i vincoli del progetto (nessuna chiave o acquisto senza autorizzazione, cache offline).
- **Trentino (PAT), Alto Adige, BEV/Tirol, IGN**: solo DEM, DSM, ortofoto, LiDAR o edifici LoD-1; nessuna mesh 3D o 3D Tiles trovati nei cataloghi cercati.

Non verificato (ipotesi o lettura incompleta): testo delle condizioni OGD swisstopo (la gratuità con indicazione della fonte viene solo dai metadati su opendata.swiss); CORS dei layer swisstlm3d e vegetation; **Baviera DOM-Mesh** (mesh texturizzata 2,5D per tutta la Baviera, ma in formato i3s/SLPK da scaricare e convertire, non 3D Tiles; licenza del prodotto non letta, quella generale dell'open data bavarese è CC BY 4.0 o CC BY-ND 4.0); tariffe e copertura alpina di Google; piano gratuito di Cesium ion (serve un token; i limiti citati 5 GB e 15 GB/mese vanno riverificati); regioni italiane, Salisburghese, Vorarlberg, Slovenia (cercati solo in modo generico); l'eventuale prototipo SeNECA della PAT (2017) potrebbe non essere più online.

## Google Photorealistic 3D Tiles tramite Cesium ion: termini (letti 2026-12-15)

Fatti (pagine ufficiali lette): 
- Policy Google Map Tiles (`developers.google.com/maps/documentation/tile/policies`): solo visualizzazione; vietati cache salvo quanto consentito (si rispetta `Cache-Control`), uso offline, scraping o download massivo di tessere, analisi o estrazione di dati (anche modelli 3D o del terreno derivati), contenuti derivati; si possono sovrapporre oggetti propri non derivati dalla mesh, senza coprire l'attribuzione; attribuzione obbligatoria (logo «Google Maps» più i crediti del campo `copyright`).
- Cesium ion (`cesium.com/platform/cesium-ion/pricing/`, forum staff, `cesium.com/legal/terms-for-google/`, guida all'uso dei contenuti): piano Community «personal and non-commercial use» con i Google Photorealistic 3D Tiles inclusi, **1.000 richieste di root tile al mese** (una a ogni caricamento della scena); il token ion basta (nessuna chiave Google); Schedule I: niente cache, niente scraping, niente contenuti derivati, **niente uso «con o vicino a una mappa non Google»**, crediti non oscurabili. CesiumJS mostra da solo il logo Google e i crediti dati.

Non verificato / ambiguo: definizione di «non commerciale» (la FAQ del piano dava 404); lettura esatta di «con o vicino a una mappa non Google»; screenshot personali; Google Maps Platform Service Specific Terms e Terms of Service di Cesium non letti per intero. Per i dubbi: support@cesium.com.

Scelte nell'app (vista Cesium, solo sviluppo locale con token): la mesh è un interruttore a parte, spento di default; accesa nasconde terreno, foto, pendenze, ombre, edifici swisstopo e OSM e blocca gli altri interruttori, così non sta affiancata ad altre mappe. Non si campionano quote dalla mesh, non si salvano tessere, non si pubblica con questa funzione senza ricontrollare i termini.

## DSM Svizzera — swissSURFACE3D Raster (verificato 2026-12-15, solo fattibilità; nessuna integrazione)
| Voce | Esito |
|---|---|
| Catalogo | FATTO: STAC `https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swisssurface3d-raster`, «digital surface model … including woods and constructive works», tessere da 1 km², rilievi 2010–2026 (la data varia per zona), bbox Svizzera. |
| Formato | FATTO (header letto su una tessera): GeoTIFF ottimizzato per il web (COG), 2000 × 2000 a 0,5 m, float32, compressione LZW, blocchi 512 × 512, EPSG:2056 (LV95). File di prova: 130 KB. |
| Accesso dal browser | FATTO: `access-control-allow-origin: *`, richieste `Range` risposte 206. Servono quindi un lettore TIFF (es. geotiff.js, non ancora aggiunto) e la riproiezione 2056 → 3857 (non ancora scritta). |
| Licenza | FATTO (pagina `swisstopo.admin.ch/ogd-conditions`, pubblicata 26/08/2022): uso, diffusione ed elaborazione liberi, anche commerciali; fonte obbligatoria («©swisstopo»); nessuna regola su cache o conversione nella pagina; accesso limitabile in caso di uso eccessivo. IPOTESI da verificare: le condizioni generali FSDI (geo.admin.ch/terms-of-use) citate dalla pagina non sono state lette. |
| Condizioni generali FSDI | FATTO (geo.admin.ch, pubblicate 30/05/2022, piè di pagina 01/01/2025): uso libero e gratuito senza registrazione, «subject to the provisions on fair use»; accesso limitabile per uso eccessivo, bot con alta intensità da evitare, download massivi da fare con il servizio di download; attribuzione «© Data: swisstopo»; nessuna clausola su cache o conversione. Non letta la tabella dei limiti per unità di tempo né il record geocat.ch del dataset (IPOTESI: valgono le stesse condizioni OGD). Uso adottato: letture a richiesta, 4 alla volta, nessun prefetch, nessun archivio. |
| Stato | FATTO (2026-12-15): integrato come strato DSM (`src/dem/swissDsm.ts`, dietro DSM Alto Adige, prima del terreno nudo; da z14). Una richiesta STAC per riquadro + un COG per km² toccato (~130 KB). Proiezione LV95 con proj4 (+towgs84 a 3 parametri, ~1 m; a Berna < 1 cm). Misurato in Chromium a Zermatt (zoom 16,5, 81 punti): DSM − DTM fino a +17,2 m, 38 punti su 81 oltre +2 m; 5 richieste STAC e 63 COG (~8 MB) dopo il caricamento. Memoria: 8 griglie da 16 MB in cache. |

## SkiMoMap (skimomap.com) — confronto, 2026-12-23 (solo analisi per uso personale)
| Voce | Esito |
|---|---|
| Cos'è | FATTO (pagine about, season pass, terms, attributions; app `/adventure` aperta come ospite): mappa per scialpinismo e alpinismo, «Espoo, Finland», codice proprietario, uso base gratuito, pass da 5 € per le carte nazionali. Termini: vietato copiare o ridistribuire i dati oltre l'uso personale. |
| Tecnologia | FATTO (richieste di rete): Mapbox GL con satellite e strade Mapbox (`api.mapbox.com`), terreno da tessere proprie `tiles.skimomap.com/combined-terrain/{z}/{x}/{y}.png`, piste e impianti da Open Ski Map (`…/openskimap/…mvt`). |
| Overlay | FATTO: Avalanche (≥25°, classi 25/30/35/40/45°+), Aspect, Elevation, Flats, Gradient; «Soon»: Distance, Custom, Webcams, Depth, Fresh, Forecast, Resort status. |
| Formato del terreno | FATTO (misurato su 13 tessere scaricate, poi cancellate): PNG 512 × 512, codifica Mapbox Terrain-RGB (−10000 + 0,1 · (R·65536 + G·256 + B)), non Terrarium. Quote plausibili (Zermatt z12: 1430–3383 m). Alcune tessere rispondono 500 (assenti: Zermatt z8/z13, Chamonix z12/z13, Sella z13). |
| Fonte del terreno in Svizzera | IPOTESI forte: Zermatt z12 coincide con Mapterhorn (bias 0,00 m, MAD 0,59 m, RMSE 1,04 m, 39% dei pixel uguali entro 0,15 m), appena più liscio (rugosità 1,57 contro 2,24). Quindi stesso dato di base (in Mapterhorn lì viene dalla Svizzera). |
| Fonte del terreno in Trentino | FATTO che NON è il LiDAR PAT né Mapterhorn: a Cresole z12 bias +2,3 m, MAD 5,1 m, RMSE 13,5 m su Mapterhorn; z14 bias +3,2 m, MAD 7,0 m. Contro il nostro DTM e DSM (z14) bias +3,8/+3,9 m, MAD 7,7 m, RMSE 13,7 m; a z13 bias ~+6 m. Più liscio di Mapterhorn (rugosità z14 0,39 contro 0,52) e sistematicamente più alto: IPOTESI, un DEM globale di superficie (tipo Copernicus GLO-30, 30 m). Non verificata né nominata dal sito. Limite: confronto a 256 contro 512 px campionando ogni 2 pixel, senza riallineamento; errori di qualche metro includono scarti di risoluzione. |
| Conclusione | In Trentino-Alto Adige il nostro terreno (LiDAR 0,4–1,6 m) è molto più dettagliato di quello di SkiMoMap; in Svizzera i dati di base sembrano gli stessi (Mapterhorn). Tessere cancellate dopo l'analisi, non conservate né ridistribuite. |

## Meteo — Open-Meteo, RainViewer, bollettino valanghe (letti il 2026-12-23)
| Voce | Esito |
|---|---|
| Open-Meteo, condizioni | FATTO (https://open-meteo.com/en/terms, /pricing, /licence): gratuito per uso non commerciale (niente abbonamenti o pubblicità), senza chiave, 600/min, 5.000/h, 10.000/giorno per indirizzo; dati CC BY 4.0 con link accanto a dove si mostrano; nessuna garanzia di disponibilità. Più di 10 variabili o di 2 settimane contano come più chiamate. IPOTESI: una richiesta con N punti conta N chiamate (non dichiarato). |
| Modello | FATTO (chiamate di prova su Sella, Cima Brenta, Trento): la scelta automatica e `icon_seamless` coprono 7 giorni (168 ore) con tutte le variabili; `italia_meteo_arpae_icon_2i` circa 82 ore, `meteoswiss_icon_seamless` circa 28. Usata la scelta automatica; l'API non dice quale modello applica. |
| Griglie di Open-Meteo | FATTO: libreria `weather-map-layer` GPL-2.0, dichiarata non pronta per la produzione; non usata (progetto MIT). |
| RainViewer | FATTO (https://www.rainviewer.com/api.html, transition FAQ): solo radar delle ultime 2 ore, zoom ≤ 7, un solo schema di colori, 100 richieste/min, uso personale o educativo, citazione. Non ancora integrato. |
| Bollettino valanghe Euregio | FATTO: `https://avalanche.report/bulletins/latest/EUREGIO_it_CAAMLv6.json`, italiano, ~37 KB, `access-control-allow-origin: *`. Poligoni EAWS (gitlab.com/eaws/eaws-regions) CC0. Licenza del bollettino da verificare. Non ancora integrato. |

## Neve dal satellite — Copernicus Land Monitoring Service, HR-S&I (2026-12-24)
| Voce | Esito |
|---|---|
| Prodotti usati | FATTO (documentation.dataspace.copernicus.eu): FSC Europe 20 m V2 (Sentinel-2, collezione `2bb9974a-0eb8-484d-adf1-20cc307021b6`, banda `FSCOG`, 205 = nuvole) e SWS 60 m V2 (Sentinel-1, `41fc21f0-b657-4346-a4ab-aafc8cc636f2`, banda `WSM`: 110 bagnata, 200/220/250 non osservabile). Non usato: GFSC 60 m (senza buchi di nuvole), quasi identico nella prova. |
| Accesso | FATTO (provato con `wrangler dev --remote`): Process e Catalog API del CDSE con la credenziale del Worker (uso autorizzato dall'utente). Nessun WMS/WMTS libero trovato. |
| Freschezza | MISURATO il 2026-12-24 sul Sella: ultimo passaggio 23 dicembre per entrambi; 24 date di radar e 13 di ottico dal 20 novembre. |
| Copertura radar | MISURATO nello stesso riquadro (circa 20×15 km, passaggi 20–23 dicembre): 13% bagnata, 25% ombra o deformazione radar, 19% bosco. «Niente blu» non significa neve asciutta. |
| Licenza | FATTO: «free of charge and can be used for any purpose». IPOTESI: attribuzione «Generated using European Union’s Copernicus Land Monitoring Service information» (formula vista su un sito che usa questi dati, non letta nella fonte ufficiale). |
| Quota | Condivisa con `/s2/`: 10.000 richieste al mese. Tessere da 512 px, zoom 8–12, solo Alpi. Consumo per vista misurato: circa 10–18 tessere per strato. |
| MiraNeve (miraneve.com) | FATTO (pagine pubbliche): mappa per scialpinismo in beta chiusa; usa gli stessi dati Copernicus, con frazione di neve calcolata in proprio; i termini vietano estrazioni. Non usato nulla dal sito. |

## Bollettino valanghe Euregio — avalanche.report (letto il 2026-12-24)
| Voce | Esito |
|---|---|
| Licenza | FATTO (https://avalanche.report/more/open-data): bollettini CC BY 4.0 dei servizi di Tirolo, Alto Adige e Trentino, anche per uso commerciale; riprodotti come bollettino vanno invariati; modifiche e aggiunte indicate e distinte; nessuna apparenza di ufficialità o approvazione; fonte e link all'originale. Richieste dirette dalle applicazioni ammesse nell'uso normale; in cache bisogna controllare spesso che sia aggiornato. Le icone dei problemi sono CC BY-ND (non usate). La pagina chiede un User-Agent identificativo, che un browser non permette di impostare. |
| Dati | FATTO: `https://avalanche.report/bulletins/latest/EUREGIO_it_CAAMLv6.json` (CAAMLv6, italiano, ~40 KB, leggibile dal browser; provato). Il 24 dicembre 7 bollettini su 90 micro-regioni. |
| Confini | FATTO: micro-regioni EAWS `gitlab.com/eaws/eaws-regions` (CC0), AT-07, IT-32-BZ, IT-32-TN; tutte le 90 del bollettino hanno un poligono. Semplificati (~70 m) in `public/avalanche/euregio.geojson` (129 KB) con `scripts/avalanche-regions.mjs`. |

## Mappe meteo Open-Meteo (2026-12-25)
| Voce | Esito |
|---|---|
| Libreria | FATTO: `@openmeteo/weather-map-layer` 0.3.5 e `@openmeteo/file-reader`, `GPL-2.0-only`; scelta dell'utente, con l'app MapLibre distribuita in GPL-2.0 e il sorgente MIT (NOTICE.md). INTERPRETAZIONE, non un parere legale. La libreria si dichiara non pronta per la produzione. |
| Dati | FATTO: `https://openmeteo.s3.amazonaws.com/data_spatial/<modello>/latest.json` e file `.om`, CC BY 4.0, CORS e Range; conservati 7 giorni. IPOTESI: uso diretto da un sito di terzi ammesso (il README della libreria usa questo indirizzo; nessuna condizione né limite pubblicato). |
| Modelli | FATTO (letti il 2026-12-25): ICON 2I (72 h, pioggia, neve in acqua equivalente, vento) e ICON-CH2 (120 h, senza neve distinta) coprono tutte le Alpi; DWD ICON-D2/EU non risponde sull'archivio. |
| Unità e peso | MISURATO: vento in m/s con direzione di provenienza (coerente con l'API); circa 1 MB per vista e ora. |

Riquadri dal Worker (2026-12-31): FATTO, per il tempo significativo di ICON 2I il Worker del sito legge i file `.om` del bucket, ritaglia e tiene la risposta in cache per un giorno (`/field/…`, solo quel modello); l'attribuzione resta quella di Open-Meteo. INTERPRETAZIONE: ritaglio e cache rientrano nella CC BY 4.0. Se il Worker non risponde, il browser legge i file come prima. Misure in PROJECT.md.

## Modelli per le Lyngen Alps (2026-12-25)
| Voce | Esito |
|---|---|
| Copertura | FATTO (API Open-Meteo a 69,6° N 20,2° E): MET Nordic (MET Norway, 1 km, ~2,5 giorni), ECMWF IFS (9 km, 15 giorni), UKMO 10 km e ARPEGE hanno dati; DMI e KNMI HARMONIE no. |
| File | FATTO: `metno_nordic_pp` non ha la neve distinta nei file; `ecmwf_ifs` ha `snowfall_water_equivalent`. |
| Peso | MISURATO in Chromium, vista delle Lyngen: circa 2 MB con MET Nordic, circa 11 MB in più passando a ECMWF. |
| Licenza | FATTO: dati Open-Meteo CC BY 4.0; la pagina delle licenze di Open-Meteo elenca MET Norway ed ECMWF come CC BY (non riletta per questi due modelli: IPOTESI). |

Ore passate (2026-12-25): FATTO, l'archivio elenca le corse dal browser (`?list-type=2&prefix=data_spatial/<modello>/AAAA/MM/GG/&delimiter=/`, CORS `*`) e conserva i file `.om` di ogni corsa (7 giorni secondo il README). Corse al giorno: ICON 2I 2, ICON-CH2 e ECMWF 4, MET Nordic circa 24.

## Skitourenguru (solo link)

Verificato il 2026-12-28. FATTO: il sito legge dall'indirizzo `x`, `y`, `z`, `epsg` (provato con `epsg=4326`) e `id` (un suo itinerario). Manuale ufficiale: https://www.skitourenguru.com/calc_data2/doc/Intro_IT.pdf (2024). Nelle parti lette non ci sono una licenza di riuso né un'API pubblica: l'app non scarica né mostra dati loro, apre soltanto il sito. Le condizioni d'uso (strumento aggiuntivo, senza garanzie, dati anonimi raccolti) si accettano sul loro sito. IPOTESI: i parametri non sono documentati e possono cambiare.

## Itinerari di scialpinismo dei club alpini (repository di Skitourenguru)

Verificato il 2026-12-28 su https://github.com/skitourenguru/Routes (README). FATTO, licenze per cartella: Austria (con Alto Adige e Baviera) © ÖAV, DAV, AVS, CC BY-ND 4.0; Switzerland da swisstopo e SAC, condizioni OGD di swisstopo; France © Petzl Foundation e Skitourenguru, CC BY-ND 4.0 (il README raccomanda di lisciare le geometrie: non si fa, sarebbe un adattamento non ripubblicabile); Italy licenza privata di Skitourenguru, ripubblicazione vietata senza consenso: NON usata. I dati completi elaborati da Skitourenguru (con indici di rischio) sono solo per uso privato non commerciale: non usati. IPOTESI: la conversione in tessere vettoriali è un cambio di formato ammesso da CC BY-ND 4.0 (art. 2(a)(4)), non un adattamento. Scaricati i sei GeoJSON delle tre cartelle (circa 44 MB, fuori da Git). Rigenerare: `npm run tiles:club -- data/raw/skitourenguru data/tiles/club-ski.pmtiles`.

## Meteo: ICON-CH1

FATTO, verificato il 2026-12-30: `https://openmeteo.s3.amazonaws.com/data_spatial/meteoswiss_icon_ch1/latest.json` risponde, con 34 istanti orari (circa 33 ore), `precipitation`, `cloud_cover`, vento (componenti u/v) e senza `snowfall_water_equivalent`. Modello di MeteoSvizzera a 1 km distribuito da Open-Meteo (stesse condizioni degli altri, CC BY 4.0).
