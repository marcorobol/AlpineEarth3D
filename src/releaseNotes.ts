/**
 * Novità mostrate alla prima apertura di ogni versione (src/ui/whatsNew.ts): poche righe per chi usa l'app, la più
 * recente in cima. A ogni pubblicazione si aggiunge qui la sua voce; il dettaglio tecnico sta in CHANGELOG.md.
 */
export interface ReleaseNote {
  version: string;
  items: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.25.0',
    items: [
      'App Android: le registrazioni si esportano in GPX o si caricano su Intervals.icu e Strava (Strava va ricollegato); grafico del dislivello e batteria usata.',
      'App Android: se la registrazione si ferma a telefono bloccato, tocca «Consenti in background» nel pannello.',
      'Meteo: riproduzione continua da un’ora all’altra; fascia mista pioggia/neve più stretta.',
    ],
  },
  {
    version: '0.24.3',
    items: ['App Android: ora si possono collegare Intervals.icu e Strava.'],
  },
  {
    version: '0.24.2',
    items: ['L’app Android si scarica con la versione nel nome del file.'],
  },
  {
    version: '0.24.1',
    items: ['App Android: l’uso offline ora funziona, e l’app avvisa quando c’è una versione nuova.'],
  },
  {
    version: '0.24.0',
    items: [
      '«Condividi» ora chiede che cosa: questa vista, la posizione in diretta o l’app.',
      'App Android: tasto di registrazione nella colonna, con tempo, distanza, salita e pausa. Aggiornala dal Menu del sito.',
    ],
  },
  {
    version: '0.23.1',
    items: ['Link della diretta più corto e riconoscibile.', 'App Android: icona con le montagne di Alpine Earth (aggiornala dal Menu del sito, «Scarica l’app Android»).'],
  },
  {
    version: '0.23.0',
    items: [
      'App Android (dal Menu, «Scarica l’app Android»): registra la traccia a schermo spento e la condivide in diretta con un link.',
      'Chi riceve il link segue la traccia anche dal browser, senza installare nulla.',
      '«Condividi con un amico», con codice QR.',
    ],
  },
  {
    version: '0.22.0',
    items: [
      'Vista «Inverno»: altezza della neve al suolo, stimata da stazioni e modello dove il satellite la vede.',
      'Croce al centro della vista, con il valore in quel punto.',
    ],
  },
  {
    version: '0.21.0',
    items: [
      'Nuova vista «Inverno» (bottone con il fiocco): foto recente, neve vista dal satellite e neve prevista nelle prossime 24 ore.',
      'Vento e raffiche a scie che scorrono; si possono aggiungere al meteo «Significativo».',
      'Meteo: sereno trasparente e mappa più chiara, con mare e laghi azzurri.',
    ],
  },
  {
    version: '0.20.0',
    items: [
      'Intervals.icu: collegalo dal Menu per vedere le attività in «Le mie attività» e caricarci i file importati.',
      'Meteo «Significativo»: molto più fluido passando da un’ora all’altra (ICON 2I e AROME).',
    ],
  },
  {
    version: '0.19.0',
    items: [
      'Meteo «Significativo» di ICON 2I più leggero e veloce: scarica molti meno dati, utile con connessioni deboli.',
      'Nelle viste molto larghe la mappa è un po’ meno dettagliata.',
      'Previsione oraria: una nota dice da quale modello arriva.',
    ],
  },
  {
    version: '0.18.1',
    items: ['Piste da sci: sempre sulla cartina, sulle foto insieme a strade e sentieri; non più legate allo scialpinismo.'],
  },
  {
    version: '0.18.0',
    items: [
      'Meteo «Significativo»: pioggia, mista o neve seguono il terreno vero (ICON e AROME).',
      'Nebbia e nubi basse sono puntini, così si vede anche cosa cade sotto.',
      'L’ombreggiatura del terreno passa sopra i colori.',
    ],
  },
  {
    version: '0.17.0',
    items: [
      'Livelli: strato «Stazioni» con neve, temperatura e vento misurati in quota.',
      'Meteo: nuovo modello AROME Austria a 1 km.',
      'Meteo: la neve fresca è su 24 ore, con tutti i modelli.',
      '«Le mie attività»: caselle File e Strava anche nel pannello.',
      'Il codice è ora GPL-2.0-or-later.',
    ],
  },
  {
    version: '0.16.0',
    items: [
      'Le attività di Strava compaiono in «Le mie attività», insieme ai file importati.',
      'Con più fonti, le scegli dalle caselle sotto «Heatmap» o «Le mie attività».',
      '«Le mie attività» si apre da Livelli o dall’etichetta in basso.',
    ],
  },
  {
    version: '0.15.0',
    items: [
      'L’app si può installare: avviso all’apertura e tasto nel Menu.',
      '«Le mie attività» e «Heatmap» si escludono; Livelli a griglia anche su computer.',
      'Livelli, Menu, schede e meteo non si aprono più insieme.',
      'Curve di livello: in automatico la scheda è accesa solo quando si vedono.',
      'Menu: licenze delle librerie.',
    ],
  },
  {
    version: '0.14.1',
    items: ['Informativa sulla privacy aggiornata: collegamento a Intervals.icu (in preparazione) e percorsi salvati offline.'],
  },
  {
    version: '0.14.0',
    items: [
      'Le mie attività: la legenda filtra per tipo elenco, tracce e heatmap.',
      'Accendendo «Le mie attività» da Livelli si apre il pannello; importa e inquadra sono in alto.',
      'Barre di scorrimento sottili in tutti i pannelli.',
      'Le attività di Strava non vengono più salvate nelle aree offline.',
    ],
  },
  {
    version: '0.13.0',
    items: [
      'In Livelli: «Le mie attività» e «Heatmap», con le etichette in basso per spegnerle.',
      'Le mie attività si aprono sulla mappa, anche dal menu: elenco, importazione ed eliminazione.',
      'Dalla scheda di una traccia torni all’elenco con «‹ Tutte le mie attività».',
    ],
  },
  {
    version: '0.12.0',
    items: [
      'Le mie attività: elenco delle tracce, con un tocco le inquadri e col cestino le elimini.',
      'Uso offline: la mappa di un percorso si salva con un tocco solo, anche chiudendo la scheda.',
      'Aree salvate: l’anteprima mostra la mappa con la traccia.',
    ],
  },
  {
    version: '0.11.0',
    items: [
      'Aree salvate: ora tengono anche la traccia e l’anteprima, con «Mostra».',
      'Attività importate: puoi cambiare lo sport dalla scheda.',
      'Curve di livello automatiche sulla cartina da vicino; in Livelli anche «sempre» o «spente».',
      'Computer: scheda dell’itinerario più larga.',
    ],
  },
  {
    version: '0.10.2',
    items: [
      'Svizzera: corretto il terreno piatto con «Edifici e alberi» accesi.',
      'Svizzera: edifici e alberi da zoom 14, con il modello a 2 m.',
      'Corretto il conteggio dei dati scaricati, molto gonfiato con il meteo.',
    ],
  },
  {
    version: '0.10.1',
    items: [
      'Il meteo si apre sul tempo significativo.',
      'Vento: frecce più fitte.',
    ],
  },
  {
    version: '0.10.0',
    items: [
      'Meteo: nuove viste per raffiche, zero termico, quota neve, nubi basse e temporali.',
      'Tempo significativo: ora mostra anche le nubi basse e, con più modelli, i temporali.',
    ],
  },
  {
    version: '0.9.0',
    items: [
      'Meteo: timeline continua tra i giorni, che scorre sotto il cursore; la mappa la segue.',
      'Meteo: viste per vento, temperatura, neve al suolo e neve fresca in 48 ore.',
      'Nomi degli stati nelle viste ampie.',
    ],
  },
  { version: '0.8.1', items: ['Meteo: con ICON-CH e MET Nordic il tempo significativo mostra anche neve e mista, stimate da temperatura e umidità.'] },
  {
    version: '0.8.0',
    items: [
      'Meteo: «Tempo significativo», una mappa a colori di nuvole, nebbia, pioggia, neve e temporali.',
      'Meteo: modello ICON-CH1 (1 km, 33 ore) sulle Alpi.',
      'Meteo: cambiando modello resti sullo stesso giorno e ora; le frecce del vento stanno sopra le mappe.',
    ],
  },
  { version: '0.7.2', items: ['Meteo: coste e confini sopra pioggia e nuvole, più marcati.'] },
  {
    version: '0.7.1',
    items: [
      'Meno nomi sulla mappa quando è lontana; il triangolo delle cime è posato sulla vetta.',
      'Meteo: le ore del giorno si scaricano più in fretta.',
      'Meteo su computer: la mappa non si sposta più con il pannello di lato.',
    ],
  },
  { version: '0.7.0', items: ['Alla prima apertura di una nuova versione vedi le novità. Le ritrovi nel Menu, «Novità».'] },
  { version: '0.6.2', items: ['Meteo: scegliendo un giorno si parte dall’alba e le ore successive si scaricano in anticipo; la riga sotto il cursore segna quelle pronte.'] },
  {
    version: '0.6.0',
    items: [
      'Avviso quando è disponibile una nuova versione.',
      'Scialpinismo: itinerari dei club alpini per Austria, Alto Adige, Svizzera e Francia.',
      'Itinerari e tracce: profilo altimetrico, tratti critici rispetto al bollettino valanghe e mappa da salvare per l’uso offline.',
      'Meteo: nuvole, vento a richiesta, confini e città, valori del punto sotto la croce, giorno e notte sul cursore.',
      'Nomi anche in lingua originale, confini sulla cartina, sentieri più sottili.',
    ],
  },
];
