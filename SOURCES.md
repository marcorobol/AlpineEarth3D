# Fonti verificate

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
| Brand guidelines | FATTO (https://developers.strava.com/guidelines/, rev. 2025-09-29): per l'interoperabilità usare "Powered by Strava" o "Compatible with Strava"; collegamenti ai dati originali con il testo "View on Strava", leggibile e riconoscibile come link (grassetto, sottolineato o arancio #FC5200); niente "Strava" nel nome dell'app, loghi non modificati né più evidenti del nome dell'app. Nell'app: testo "Powered by Strava" nel pannello e nelle attribuzioni (senza il logo ufficiale, non scaricato), "View on Strava" in grassetto arancio nel popup. |
| Heatmap globale di Strava | FATTO: non è un prodotto dell'API (nessuna documentazione su developers.strava.com; le tessere usano firme di sessione di utenti registrati, secondo la wiki OSM). Non usata. |
| Privacy Strava | https://www.strava.com/legal/privacy |

## Non ancora verificato
TopoAlpin (benchmark, a parte l'uso di AGEA), mesi di volo AGEA, scaricamento del DTM 5 m del Veneto, DTM PAT 0,5 m oltre l'area di prova e al confine con l'Alto Adige, testo legale della licenza Copernicus sul CDSE, PU effettive per tessera, fonti Veneto, swisstopo/BEV, Cesium su GPU reale (frame/s, memoria GPU).
