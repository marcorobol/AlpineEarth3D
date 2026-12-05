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

L'ortofoto del Trentino passa da un proxy del server Vite (il WMS provinciale non invia CORS): funziona con `npm run dev` e `npm run preview`, non con un hosting statico della cartella `dist/`.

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
