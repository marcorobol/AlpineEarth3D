# Fonti verificate

Legenda: **FATTO** = verificato con richiesta reale o documento ufficiale nella data indicata; **IPOTESI** = dichiarato da terzi o non ancora controllato. Nessun dataset è stato scaricato; solo singole tessere di prova (pochi KB) e documenti di capabilities/licenza.

Punto di prova: Sella (46.5097 N, 11.7763 E); Canazei (46.4766 N, 11.7700 E); Arabba (46.497 N, 11.875 E, Veneto).

## Terreno — Mapterhorn (verificato 2026-12-05)

| Voce | Esito |
|---|---|
| TileJSON | FATTO: `https://tiles.mapterhorn.com/tilejson.json` → `encoding: terrarium`, `tileSize: 512`, WebP, `scheme: xyz`. Nessun `maxzoom` dichiarato nel TileJSON. |
| HTTPS / CORS | FATTO: HTTPS, `access-control-allow-origin: *`. |
| Zoom massimo sulla Sella | FATTO: z10–z15 → 200; z16, z17, z18 → 404. Il renderer usa quindi maxzoom 15 (sovra-zoom oltre). Passo griglia della tessera a z15/512 px a 46,5° N ≈ 1,64 m (calcolato, non risoluzione del dato). La pagina data-access cita archivi fino a z17: in questa zona non disponibile. |
| Sorgenti per la regione | FATTO (da `https://download.mapterhorn.com/attribution.json`): `ittrentino` "LiDAR PAT 2014 integrato con voli 2018…", **5,0 m**, CC BY 2.5; `itbozen` "DGM 2,5m", **2,5 m**, CC0; `tinitaly` 10 m CC BY 4.0; `glo30` Copernicus 30 m. Veneto non presente come sorgente dedicata. |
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
| Fuori copertura | FATTO: PNG `TRANSPARENT=true` → trasparente **solo** fuori dal rettangolo del file sorgente (Arabba) e, dentro il rettangolo, solo alle risoluzioni piene. Misura 2026-12-05 su Val Gardena (BZ, dentro il rettangolo): tessera 1,2 km × 256 px → 0 pixel bianchi; 2,4 km → 310 bianchi; 4,8 km → 12.196 bianchi + 4.249 quasi-bianchi. Le panoramiche codificano il "nessun dato" come bianco opaco. Mitigazione: BZ disegnato sopra TN e filtro dei quasi-bianchi connessi al bordo per tessere ≥ 2 km (`src/lib/nodataMask.ts`). Nelle tessere TN reali ci sono pixel bianchi puri (es. Canazei: 286 su 65.536, tetti), quindi un filtro globale del bianco non è accettabile. Tessere PNG ~190 KB/256 px in area urbana. |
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

## Non ancora verificato
TopoAlpin (benchmark), DTM PAT 0,5 m originale, DSM ghiacciai BZ 2023, scene Sentinel-2 datate (Copernicus Data Space), fonti Veneto, swisstopo/BEV.
