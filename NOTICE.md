# Licenze

Il codice di Alpine Earth 3D scritto in questo repository è distribuito con licenza **MIT** (file `LICENSE`).

**L'app MapLibre pubblicata (`index.html`) è distribuita con licenza GPL-2.0** (testo in `licenses/GPL-2.0.txt`), perché
include [`@openmeteo/weather-map-layer`](https://github.com/open-meteo/weather-map-layer), `GPL-2.0`, usata per le
mappe meteo (`src/weather/`) insieme a [`@openmeteo/file-reader`](https://github.com/open-meteo/typescript-omfiles)
(MIT, che legge il formato `om` di Open-Meteo). Chi ridistribuisce l'app compilata deve rispettare la GPL-2.0. Il codice sorgente
completo è in questo repository (le versioni esatte delle dipendenze sono in `package-lock.json`).

La pagina CesiumJS (`cesium.html`) non include quelle librerie e non cambia: resta MIT, con CesiumJS in Apache-2.0.

Due dipendenze di `geotiff` con licenza Apache-2.0, incompatibile con la GPL-2.0 (`lerc`, `web-worker`), non entrano
nella build: l'app non le usa (`scripts/vite/licenses.ts`). La build genera `licenses.txt` con la GPL-2.0 e gli avvisi
di copyright delle librerie, raggiungibile dal Menu.

I dati mostrati hanno le proprie licenze, citate nell'app e in `SOURCES.md`.
