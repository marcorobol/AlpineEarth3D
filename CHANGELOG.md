# Changelog

## Non rilasciato

### Aggiunto
- Aprire nell'app una posizione ricevuta su WhatsApp o da altre app: con l'app installata su Android (Chrome), "Condividi → Alpine 3D" porta la mappa sul punto con un segnaposto (nome e coordinate, "Togli il segnaposto"), zoom 12–16 e vista inclinata; i parametri della condivisione vengono tolti dall'indirizzo, così un ricaricamento non la ripete. Manifest: `share_target` (GET su `./` con `title`, `text`, `url`) e `protocol_handlers` per `geo:` (solo Chrome desktop). Lettore puro `src/lib/sharedLocation.ts`: URI `geo:` (anche `geo:0,0?q=lat,lng(nome)`), Google Maps (`q`, `query`, `ll`, `destination`, `@lat,lng,zoom`, `/place/…/data=!3d!4d`, `/search/`, `/dir/`), il formato di WhatsApp (`maps.google.com/maps?q=lat%2Clng`), Apple Maps (`ll`, `q`, `coordinate`), OpenStreetMap (`#map=`, `mlat/mlon`), Komoot e altri link `@lat,lng`, Bing, HERE, Waze, Mapy, link di questa app, coordinate scritte (decimali con almeno 3 cifre o gradi/primi/secondi). Coordinate fuori intervallo e 0,0 scartate. I link brevi senza coordinate (`maps.app.goo.gl`, `goo.gl/maps`, `g.co/kgs`) passano dal Worker (nuovo percorso `/link`): segue al più 5 rinvii solo tra quei domini e restituisce il link finale senza scaricarlo, solo da origini ammesse. Se il link porta a un indirizzo senza coordinate si cerca il nome con Photon, con avviso "verificala sulla mappa"; se non si trova nulla, avviso chiaro. Funziona anche offline per i link con coordinate (la pagina `./?…` è già nella cache del service worker). Verificato in Chromium: messaggio WhatsApp, `geo:`, link breve con Worker simulato, testo senza posizione, ricaricamento, apertura senza rete dalla build. Informativa aggiornata.
- Pannello Livelli, fotografie: "Esri World Imagery" selezionabile da solo (prima era solo uno sfondo dentro gli altri set), nel gruppo "Tutto il mondo" con "Sentinel-2 2024 senza nubi" e "Sentinel-2 di un giorno a scelta" (prima "Satellite" con "Solo Sentinel-2" e "Satellite del giorno"). "Più recenti" diventa "Migliore per zona" (ortofoto più dettagliata della zona, poi Esri, poi Sentinel-2): il vecchio nome si confondeva con il satellite del giorno. Identificativi invariati, le scelte salvate restano valide. Esri compare solo nelle build con la chiave (sito pubblicato).
- Attività nel pannello Livelli: "Escursionismo" (com'era: numeri, difficoltà T1–T6, ferrate, Alte Vie) o "Mountain bike": sentieri e forestali colorati per scala MTB (S0 verde, S1 blu, S2 rosso, S3 nero, S4+ viola scuro; senza scala grigio sottile), itinerari MTB numerati con fascia viola e numero; niente ferrate, scalinate, numeri escursionistici. Fuori dal Nord-Est usa il campo `mtb_scale` delle tessere OpenFreeMap. La scelta resta salvata; il cambio non ricarica lo stile. Misurato in Chromium: Arco–Garda z13 7 itinerari (731, 734, 735, 737, 742, 750), Sella z14 3748 tratti, 1045 con scala MTB (350 S0). L'estrattore scartava la scala 0: corretto e archivio rigenerato da un nuovo download Geofabrik (2026-12-08, autorizzato, 13.712 tratti S0). Numeri di più percorsi sullo stesso tratto separati da " · " anche per MTB, bici e scialpinismo. In sviluppo `/local-dem/` serve anche archivi `.pmtiles` con richieste Range, per provarli prima del caricamento.
- Sentieri OpenStreetMap propri per il Nord-Est (Trentino-Alto Adige, Veneto, Friuli-Venezia Giulia, Emilia-Romagna): tutti i numeri dei percorsi (SAT, AVS, CAI, anche più numeri sullo stesso tratto, es. "627 · AV2"), difficoltà CAI/SAC (T1–T2 rosso, T3 rosso scuro, T4–T6 nero a puntini), ferrate in nero, Alte Vie in arancio fin dalla vista d'insieme (z9). Estratto Geofabrik `italy/nord-est` del 2026-12-08 scaricato con autorizzazione (628 MB, cancellato dopo l'uso): `scripts/osm/extract_trails.py` (pyosmium) e `npm run tiles:trails` danno un archivio PMTiles vettoriale z9–14 di 109,6 MiB (29.869 tessere) nel bucket R2, servito dal Worker come gli archivi DEM. Fuori dal confine dell'estratto (semplificato a ~1 km) restano i sentieri OpenFreeMap; strade e impianti vengono sempre da OpenFreeMap. Misurato in Chromium con l'archivio locale: Pordoi z14,5 13 numeri distinti nelle tessere (prima 5), Brenta z14 49 numeri e 32 tratti di ferrata. Nell'archivio ci sono anche percorsi MTB, bici, scialpinismo e piste da sci, non ancora disegnati.
- Strade, sentieri e impianti a fune (interruttore nella colonna a destra, acceso di default), dalle stesse tessere OpenFreeMap dei nomi: nessuna fonte nuova. Strade colorate per importanza, forestali tratteggiate chiare, sentieri rossi tratteggiati, impianti in scuro, numeri dei sentieri (SAT/AVS) lungo il tracciato da z13, Alte Vie, Sentiero Italia e Via Alpina evidenziati in arancio. Verificato in Chromium a Canazei e al Pordoi. Difficoltà escursionistica, ferrate e piste non sono nelle tessere.
- Pulsante "Migliora la qualità" nella colonna a destra: chiede conferma, poi usa una mesh del terreno 2× più fitta (tessere DEM dichiarate grandi la metà, anche per l'ombreggiatura) e tiene più nitide le foto lontane nelle viste inclinate (al massimo 4 livelli di zoom sullo schermo invece di 9,3). Solo per la sessione: alla riapertura si torna ai parametri standard. Misurato in Chromium sul Sella (`#14.5/46.5085/11.8285/200/62`): 365 → 977 richieste, 11,2 → 26,8 MB, caricamento 7 → 28 s. Il dettaglio non si applica al terreno: MapLibre 6.21 ignora questi parametri nella mesh e il terreno diventa piatto.
- Fotografie "Solo rilievo (senza foto)": nessuna immagine e ombreggiatura sempre accesa, per vedere la sola forma del terreno. Disponibile ovunque.
- Esri World Imagery in tutto il mondo (non più solo sulle Lyngen), da z12, sopra Sentinel-2 e sotto le ortofoto ufficiali, in tutti i set tranne "Solo Sentinel-2" e "Satellite del giorno". Risoluzione e data variano per zona e non vengono dichiarate. Il contratto Esri (art. 3.1.d.6) ammette la cache solo entro le intestazioni HTTP (24 h): tessere fuori dalla cache offline e da "Scarica questa zona". Esri riceve richieste anche dove poi si vede un'ortofoto ufficiale (le tessere sotto vengono comunque caricate). Quota gratuita: 2 milioni di tessere al mese, poi il servizio si ferma fino al mese successivo e resta Sentinel-2.
- Lyngen Alps: immagini Esri World Imagery (WorldView-3, 0,31 m dichiarati, estate 2019/2025) da z12, sopra Sentinel-2, nel set "Più recenti". Attive solo se la build ha la chiave gratuita ArcGIS Location Platform dell'utente (secret `ESRI_API_KEY`, mai in Git); senza chiave o con chiave non valida resta Sentinel-2, con avviso. Tessere Esri escluse dalla cache offline e da "Scarica questa zona" (uso offline non verificato). Informativa aggiornata.
- Lyngen Alps (Norvegia): "Alta definizione" usa il DTM laser Kartverket 0,5 m dal WCS pubblico (CC BY 4.0, gratuito), da z16; sotto e attorno resta Mapterhorn, che lì ha lo stesso rilievo a 1 m. Lo strato WCS ora gestisce anche UTM 33 e WCS 1.0.0; gli 0 del servizio (buchi ai passi 2–16 m) contano come dato assente, con un secondo tentativo sulle risposte d'errore. Nuovo luogo "Jiehkkevárri". Ortofoto ad alta risoluzione non disponibili senza credenziali (Norge i bilder): lì le immagini restano Sentinel-2 10 m. Informativa aggiornata.
- "Alta definizione" in Trentino con il DTM LiDAR PAT 0,5 m (terreno nudo, CC BY 4.0) nelle stesse quattro zone del DSM: Sella-Pordoi-Canazei e Marmolada a z18, Catinaccio e Pale di San Martino a z17 (~0,8 m). Prima lì c'era Mapterhorn 5 m. 583 fogli scaricati con autorizzazione (`npm run tiles:fetch -- --dtm`), sei archivi PMTiles da 80–188 MiB (788 MiB) nel bucket R2, serviti dal Worker come quelli del DSM. Descrizione di "Alta definizione" aggiornata.
- Uso offline, fase B: "Scarica questa zona" nel pannello Livelli. Area dello schermo vista dall'alto (allargata del 50%), dal livello 8 fino al dettaglio scelto (zoom 10–18); stima di tessere per fonte e peso (dalle tessere già salvate), poi download con barra di avanzamento e "Annulla". Le tessere passano dal service worker come quelle viste navigando: fotografie del set scelto, terreno attivo (anche Alta definizione e DSM, calcolati nel browser), nomi con i caratteri, curve. Escluso il Satellite del giorno (quota Copernicus). 6 richieste contemporanee, al massimo una ogni 75 ms per server (sotto le 1200/min di swisstopo), massimo 20.000 tessere per volta. Gli URL WMS con `{bbox-epsg-3857}` sono costruiti con le stesse operazioni di MapLibre, così coincidono con quelli salvati. Misurato in Chromium a Canazei (vista a z13, dettaglio zoom 14): 1392 tessere, stima 52 MB, scaricati 42 MB in 93 s; senza rete la vista dall'alto a z14 si carica senza alcun avviso. Le viste inclinate vedono oltre l'area scaricata: lì mancano tessere. Informativa aggiornata.
- Uso offline, fase A: sito installabile come app (manifest, icone) e service worker proprio, senza librerie. Salva il codice del sito all'installazione e ogni tessera già vista (immagini, terreno Mapterhorn e Alto Adige, archivi DSM Trentino, nomi) per 30 giorni, 1 ora per Sentinel-2 delle date recenti; anche i 404 ("qui non c'è nulla"), così offline non sembrano guasti. Gli intervalli di byte degli archivi PMTiles diventano voci a sé (la Cache API rifiuta i 206 e ignora il frammento `#`, quindi l'intervallo va nella query). Nel pannello Livelli: spazio occupato, richiesta di archiviazione persistente e pulsante per svuotare. Senza rete gli avvisi dicono che si vedono solo le zone già visitate. Verificato in Chromium spegnendo il server e bloccando ogni host esterno: pagina, codice, Canazei con DSM Trentino e Zermatt si ricaricano senza rete. Informativa aggiornata.
- DSM Trentino (edifici e alberi) su tutta la provincia a z16 (~1,6 m/px) sul sito pubblicato, sotto le zone a piena risoluzione. Scaricati con autorizzazione tutti i 25.201 fogli DSM First 2014/2018 dell'indice ufficiale (193,5 GB in 105 min, cancellati dopo l'uso; `npm run tiles:region`); ogni pixel z16 è la media delle celle 0,5 m sotto di lui. 191 blocchi z12, 5,38 GiB di tessere in 21 archivi PMTiles da 28–289 MiB (`npm run tiles:region:pack`), caricati su R2 (due controllati byte per byte con la copia locale). L'app chiede a ogni archivio solo le tessere dei propri blocchi z12 (i riquadri si sovrappongono). Verificato con Worker e R2 simulati: Trento, Riva e Madonna di Campiglio mostrano "passo 1,7 m" e leggono un solo archivio ciascuno; a Canazei resta la zona a 50 cm.
- "Satellite del giorno" su tutto l'arco alpino (prima solo attorno al Trentino-Alto Adige): stessa area nel Worker e nel sito (`worker/s2Region.ts`). Fuori area la lista delle date è sostituita da "Satellite del giorno disponibile solo nelle Alpi". Verificato con l'anteprima del Worker: Zermatt, Chamonix, Grossglockner e Sella con tessere 200; Francoforte nessuna richiesta.
- Ortofoto dei paesi alpini confinanti nel set "Più recenti": SWISSIMAGE (swisstopo, 10 cm), basemap.at (Austria, 29 cm), Baviera (LDBV) e BD ORTHO IGN (Alpi francesi, 20 cm), tutte senza credenziali. Nuovo protocollo `whitemask://` che toglie il bianco di "nessun dato" e trasforma 404 ed errori di rete in tessera vuota; livello minimo per sorgente. Verificato in Chromium a Zermatt, Engadina, Passo del Groppo, Innsbruck, Zugspitze e Chamonix. Informativa aggiornata.
- DSM Trentino (edifici e alberi) anche sul sito pubblicato, in quattro zone scelte: Sella-Pordoi-Canazei e Marmolada a 0,5 m (z18), Catinaccio-Vajolet e Pale di San Martino a ~0,8 m (z17). 583 fogli PAT DSM First scaricati con autorizzazione (`npm run tiles:fetch`), sei archivi PMTiles da 104–259 MiB (1,04 GB in totale) nel bucket Cloudflare R2 `alpine-earth-dem`, serviti dal Worker su `/dem/<id>.pmtiles` (richieste Range, solo origini ammesse). L'app legge un archivio solo quando la vista entra nella sua zona. Scrittore PMTiles v3 proprio (`npm run tiles:pack`), verificato nei test con il lettore ufficiale `pmtiles`; zone in `src/config/demArchives.ts`, condiviso da script, app e Worker. Verificato con Worker e R2 simulati: ogni zona legge il proprio archivio, nessuna fessura al confine tra le parti; a Canazei stessa quota e immagine delle tessere locali. Il Vajolet non ha LiDAR PAT (fogli 404 anche per il DTM): lì resta il DSM Alto Adige 2,5 m.
- Ortofoto nazionali AGEA 2023 (Trentino-Alto Adige, Friuli) e 2024 (Veneto, Lombardia, Piemonte, Valle d'Aosta), 20 cm, CC BY 4.0, dal geoportale AGEA senza credenziali né Worker. Il set "Più recenti" mette l'Alto Adige 2023 sopra, poi AGEA 2023 e 2024, poi Sentinel-2; nuovi set "AGEA 2023–2024 (nazionale)" e "Trentino 2015". Verificato a Canazei (AGEA 2023), Arabba e Marmolada sud (AGEA 2024), Selva (Alto Adige 2023): 470 tessere, tutte 200. Informativa aggiornata.
- Pulsante "La mia posizione": geolocalizzazione del browser, punto sul terreno 3D con cerchio di precisione, aggiornato finché attivo; zoom in base alla precisione; avvisi per permesso negato, posizione non disponibile o tempo scaduto. La posizione resta nel browser (informativa aggiornata). Verificato con posizione simulata al Passo Pordoi, cambio di terreno e permesso negato.
- Curve di livello (interruttore nel pannello Livelli, spento di default): calcolate nel browser con maplibre-contour dalle tessere Mapterhorn, equidistanza da 200 m a 20 m secondo lo zoom (mai sotto 20 m), direttrici ogni 5 curve con la quota. Funzionano ovunque; nessun dato o servizio nuovo.
- Informativa sulla privacy (`privacy.html`, art. 13 GDPR), collegata dal pannello Livelli: titolare, dati trattati, servizi esterni con link alle loro informative (verificati 2026-12-06), trasferimenti extra UE, diritti.
- Statistiche delle visite sul sito pubblicato con Cloudflare Web Analytics (senza cookie), solo nelle build di GitHub Pages.
- Nomi di cime (con quota), passi, paesi e frazioni, strade, laghi e fiumi, da OpenFreeMap (OpenStreetMap, gratuito, senza chiave): interruttore "Nomi di cime, paesi e strade" nel pannello Livelli, attivo di default. Etichette vettoriali dritte sullo schermo alla quota del terreno, in italiano dove OSM lo ha. Stile controllato con il validatore ufficiale di MapLibre nei test.
- "Satellite del giorno": Sentinel-2 L2A (10 m) di una data a scelta tra i passaggi degli ultimi 90 giorni sul centro della vista (catalogo STAC pubblico del CDSE), predefinita la più recente con nubi ≤ 20% sulla scena. Tessere dal Worker (`/s2/…`, Process API con OAuth nei secret Cloudflare): solo zoom 8–14, solo Trentino-Alto Adige, solo origini ammesse; cache di bordo e cache browser lunga per le date definitive; un nuovo tentativo sui 5xx. La stagione segue la data: a dicembre si attiva il filtro "Inverno". Verificato con l'anteprima del Worker: Sella e Marmolada del 5 dicembre 2026, 51 e 46 tessere per vista.
- Terreno "Con edifici e alberi" nel pannello Livelli: DSM Alto Adige 0,5 m dove c'è, poi 2,5 m (WCS provinciale, CC0), e fuori provincia lo stesso terreno di Alta definizione. Misurato: a Ortisei il 53% della tessera centrale sta oltre 2 m sopra il terreno nudo, con il campanile a +42 m. Pareti stirate e boschi in rilievo sono limiti noti.
- DSM Trentino 0,5 m (LiDAR PAT DSM First, CC BY 4.0) nell'area di prova di Canazei: 16 fogli scaricati con autorizzazione, tessere locali da `npm run tiles:tn -- data/raw/tn-lidar-2014-dsmfirst-05 data/tiles/tn-dsm-05`, prima scelta della modalità "Con edifici e alberi". La pipeline riconosce il DSM dal nome della cartella dei fogli.
- Workflow `.github/workflows/worker.yml`: deploy automatico del Cloudflare Worker su push in `main` che tocca `worker/**` (typecheck, lint e test del Worker prima di `wrangler deploy`), o a mano. Richiede i secret `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`. Non ancora eseguito.

### Corretto
- `cesium.html` sul server di sviluppo e `npm run build` nelle worktree git: il plugin dei file di Cesium cercava il pacchetto solo in `./node_modules` e serviva la pagina HTML al posto dei JSON di Cesium. Ora lo risolve come un import.

### Cambiato
- Avvisi delle tessere non caricate: scompaiono da soli dopo 10 s o al tocco (un tocco li chiude tutti); poi la stessa fonte resta muta per 2 minuti, così con la rete instabile l'avviso non torna subito. Verificato in Chromium con le tessere AGEA bloccate.
- Luoghi: tolti Canazei e Selva di Val Gardena; aggiunti Dolomiti di Brenta, Monte Bianco, Gran Sasso ed Etna (quota non indicata: cambia con le eruzioni).
- Nomi di torrenti e canali dritti verso chi guarda (seguono ancora il corso d'acqua): posati sul suolo erano illeggibili guardando il versante di taglio.
- Nomi delle cime nelle viste radenti: vince la cima più alta (prima il rank di OpenMapTiles, che vale solo dentro la propria cella) e il nome può stare sopra, sotto o di lato. Misurato da Piz Boè verso sud a 85° di inclinazione: 44 → 63 nomi, cime oltre 3000 m da 3 a 10 (ora compare la Marmolada). Oltre la distanza a cui MapLibre smette di disegnare il terreno (qui il nome più lontano è Cima d'Asta, circa 40 km dal centro della vista) non ci sono nomi. Abbassare il livello minimo del layer non aggiunge nomi (+2).
- Pannello Livelli più corto: tolta la sezione di testo sul terreno (la fonte al centro è nella barra in basso, il pulsante con l'albero ha la sua descrizione).
- "Satellite del giorno" in tutto il mondo (prima solo l'arco alpino): il Worker accetta tessere ovunque. La quota gratuita CDSE resta la stessa (circa 200 viste nuove al mese, condivise). Ai poli d'inverno non ci sono passaggi utili (notte polare).
- Fotografie: l'elenco mostra solo i set con immagini nella zona guardata (filtro sui riquadri, poi controllo sulle tessere al centro della vista a pannello aperto), più quello scelto; ordinato in "Più recenti", "Archivio di questa zona" (dal più recente) e "Satellite". Nomi espliciti ("Alto Adige 2020"…). Tolti i filtri per stagione (quasi tutte le fonti non indicano i mesi di volo).
- Colonna a destra: tolti i pulsanti di rotazione (restano gesti, Q/E e la bussola); al loro posto gli interruttori a portata di mano per edifici e alberi, nomi, curve di livello e ombreggiatura, tolti dal pannello Livelli.
- Terreno automatico: nel pannello Livelli non si sceglie più tra "Alta definizione" e "Mapterhorn" (l'alta definizione usava già Mapterhorn dove non ha dati propri). Resta l'interruttore "Edifici e alberi in rilievo". Chi aveva scelto Mapterhorn passa all'automatico.
- Fascia in basso più bassa. Barra informativa su una riga (immagine · terreno · quota); toccandola si aprono i dettagli, e la scelta resta. Attribuzioni proprie al posto di quelle di MapLibre: solo le fonti il cui riquadro e livello minimo coprono la vista (le ortofoto dei paesi confinanti non compaiono più in Trentino; il terreno cita Bolzano e Trento solo lì), in una riga breve sempre visibile con OpenStreetMap collegato e la dicitura EOxCloudless; elenco completo con licenze dietro "ⓘ Fonti". Misurato in Chromium al Pordoi: sul telefono (iPhone 13) la fascia passa da 311 a 143 px su 664 (pulsante Livelli compreso), su desktop 1280×800 da 126 a 78 px. Sul telefono la scala è nascosta (finiva sopra la barra).
- "Terreno al centro" dice da quale dato viene il terreno Mapterhorn (aree pubblicate da Mapterhorn, strato invisibile): per esempio "LiDAR Provincia di Trento, passo 5 m", "TINITALY 10 m" in Veneto, "swissALTI3D 50 cm, qui circa 1,7 m" dove le tessere fino a z15 limitano il dettaglio. Descrizioni dei tre terreni riscritte: "Alta definizione" differisce da Mapterhorn solo in Alto Adige. Verificato a Canazei, Arabba, Selva, Zermatt, Innsbruck e Bormio.
- Il titolo in alto mostra la località al centro della vista (paese, frazione, cima con quota, o il luogo più vicino con la distanza), ricavata dai nomi OpenFreeMap già caricati, senza richieste in più. Cliccandolo, o premendo "/", diventa un campo di ricerca: luoghi salvati più suggerimenti Photon (OSM) in tutto il mondo con priorità ai luoghi vicini alla vista (fuori regione restano solo Sentinel-2 e Mapterhorn), frecce e Invio per scegliere, Esc per chiudere. Verificato in Chromium: Canazei → "Canazei, Paese", Piz Boè → "Cima, 3152 m"; "rifugio boe" → Rifugio Boé e volo sul punto.
- Rotazione col mouse come in Google Earth: tasto destro (o Ctrl + trascina) gira e inclina attorno al punto del terreno sotto il cursore (`dragRotate` di MapLibre con `around: 'pointer'`). Il verso non dipende più da dove si clicca. Misurato in Chromium: il punto cliccato resta entro 0,1 px durante rotazioni e inclinazioni, contro 190 px con la rotazione attorno al centro. Al limite di inclinazione (85°) il punto può spostarsi. Se il trascinamento parte dal cielo si ruota attorno al centro.

### Corretto
- La scelta della data di "Satellite del giorno" restava visibile dopo aver scelto un altro set (lo stile della riga prevaleva sull'attributo hidden).
- Schermi stretti (≤ 760 px): "Terreno al centro" era nascosto. Ora immagine e terreno stanno affiancati e la posizione va sotto, con il testo a capo invece che troncato. I comandi a destra si appoggiano sopra la barra qualunque sia la sua altezza (prima la coprivano); sugli schermi anche bassi (≤ 760 px) zoom e inclinazione restano ai gesti. Verificato in Chromium a 390 × 844, 360 × 640 e 700 × 900.
- Cambio di terreno dal pannello Livelli senza ricaricare: lo stile veniva aggiornato per differenze e MapLibre continuava a usare il terreno precedente, con quote miste (fino a +170 m a Canazei passando da "Con edifici e alberi" ad "Alta definizione"). Ora lo stile viene ricostruito da zero. Verificato in Chromium: le quote dopo il cambio coincidono con quelle dopo una ricarica, in entrambe le direzioni.
- Zone bianche sull'ortofoto Trentino 2015 al Pordoi (e lungo il confine provinciale). Fuori dalla copertura il WMS PAT restituisce, anche a piena risoluzione, un riempimento quasi-bianco piatto e opaco. Prima il filtro valeva solo per le panoramiche. Ora sulle tessere sotto i 2 km si tolgono le regioni quasi-bianche (≥ 246 per canale) che toccano il bordo, sono piatte (salti ≤ 3 tra pixel vicini) e superano i 512 px: sotto si vede Sentinel-2. Misurato su tessere reali: Pordoi z16–z18 tolto al 100%; neve e calcare di Marmolada, Pale e Adamello a z17–z18 intatti (0 px tolti); tetti di Canazei intatti. Verificato in Chromium sulle viste del Pordoi.
- Lago di Garda (e altre aree dove Mapterhorn si ferma prima di z15): zoomando, il terreno vicino alla camera scendeva a 0 m con uno scalino verticale. Il DEM HD ora usa la tessera Mapterhorn genitore quando quella richiesta risponde 404 (verificato a Riva: quota a terra 65 m invece di 0 m).

## 0.5.0 — 2026-12-06

### Fase 2 — valutazione CesiumJS
- Prototipo `cesium.html` con lo stesso DEM HD (heightmap 129/257 con bordi condivisi, fino a z19) e le stesse ortofoto, senza Cesium ion; pannello di misure e passaggio di vista da e verso MapLibre.
- `scripts/compare-renderers.mjs`: passo della mesh, tessere, memoria e caricamento sulle stesse viste. Risultato: al più 2× di passo con 2,5–3× di memoria, differenza visiva minima. **Decisione: MapLibre resta il visualizzatore**; Cesium solo per futuri 3D Tiles.
- DEM HD indipendente dal renderer (`src/dem/hdDem.ts`, `src/dem/setup.ts`); gli strati campionano riquadri arbitrari (`sampleBox`), con test sui bordi condivisi.

### Cambiato
- Unito il ramo con il deploy GitHub Pages (0.2.0): il prototipo Cesium e il rilevamento della fonte al centro usano lo stesso proxy PAT (Vite o Worker); su Pages le tessere locali Trentino sono disattivate (`VITE_LOCAL_DEM=off`).
- Verificato: build con `BASE_PATH=/AlpineEarth3D/` e il Worker di produzione, servita staticamente, in Chromium headless (MapLibre Canazei/Selva, Cesium Canazei): tessere PAT via Worker tutte 200, 0 errori HTTP nel visualizzatore principale.
- Limiti d'uso dei servizi documentati in SOURCES.md.
- Rimosso il controllo di esagerazione verticale: il rilievo è sempre in scala reale.

## 0.4.0 — 2026-12-06

### Fase 2 — Trentino 0,5 m (area di prova)
- Scaricati con autorizzazione i 16 fogli LiDAR PAT 2014 DTM 0,5 m attorno al Sass Pordoi (2 × 2 km, 121 MiB, CC BY 4.0), fuori da Git.
- Nuova pipeline `npm run tiles:tn` (TypeScript, senza GDAL): ESRI ASCII → mosaico EPSG:25832 → tessere Terrarium Web Mercator z12–z18 con NoData in alfa, codificatore PNG senza dipendenze.
- Le tessere, se presenti, diventano lo strato prioritario del DEM HD (servite da Vite su `/local-dem`, con indice per non chiedere tessere inesistenti); attribuzione PAT aggiunta; la barra informativa indica "DTM Trentino LiDAR 0,5 m".
- Misure (`scripts/measure-dem.mjs`): CRS EPSG:25832 confermato (allineamento migliore a spostamento nullo), scarto verticale +0,004 m rispetto a Mapterhorn, dettaglio ≈ 10× a z18.
- Verifica visiva: viste Sass Pordoi HD/Mapterhorn nello smoke test; 0 errori HTTP.

### Altro
- `utmLattice` spostato in `src/lib/lattice.ts`; ESLint ignora `.claude/`, `data/`, `screenshots/`; aggiunto `@types/node`.
- Rimosso un paragrafo duplicato nel changelog 0.3.0.

## 0.3.0 — 2026-12-06

### Fase 1 completata
- Interfaccia a schermo intero ridisegnata (vetro chiaro, carattere Instrument Sans incluso localmente): titolo del luogo con menu dei luoghi, colonna di controlli (zoom, rotazione, bussola, inclinazione, esagerazione verticale ×1–×3), pannello "Livelli", barra informativa, misure opzionali. Tasti Q/E ruotano, W/S inclinano.
- Selettore fotografie per stagione e anno: archivio Alto Adige 1982–2023 (9 annate con dati sulla Sella), Trentino 2015, Sentinel-2. Stagione mostrata solo se documentata (2015: agosto–settembre); Inverno e Primavera disattivati finché non c'è una fonte reale.
- Barra informativa: fonte fotografica realmente presente al centro (letta dal canale alfa delle tessere), risoluzione e data dichiarate; fonte e passo del terreno al centro; quota, coordinate, altezza della camera.
- Attribuzioni sempre visibili come striscia in basso (richiesto da EOX e CC BY).

### Fase 2 avviata — Ultra HD Terrain
- DEM "Alta definizione" costruito nel browser per ogni tessera: DTM Alto Adige 0,5 m → 2,5 m (WCS provinciale, CRS nativo, ricampionamento bilineare con proj4) → Mapterhorn. Tessere Terrarium 256 px fino a z18 (~0,41 m), cache condivisa tra terreno e ombreggiatura, massimo 6 richieste WCS contemporanee. Selezionabile accanto a Mapterhorn.
- Misure di dettaglio e confronto ombreggiatura con il prodotto ufficiale (SOURCES.md).
- Valutazione MapLibre vs CesiumJS basata sulla densità reale della mesh (PROJECT.md).

### Corretto
- Richieste WCS ridimensionate rifiutate (assi `E/N` invece di `i/j`) e aliasing a strisce (interpolazione al più vicino): ora `i/j` + interpolazione lineare, con test.

### Documentazione
- Adottata la roadmap in 6 fasi (0 Ricerca, 1 Primo visualizzatore 3D, 2 Ultra HD Terrain, 3 Multiseason, 4 Strumenti per la montagna, 5 Alpine Earth completo) in PROJECT.md, con i criteri di accettazione precedenti ridistribuiti per fase e lo stato della Fase 1.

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
