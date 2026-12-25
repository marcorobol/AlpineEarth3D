# Licenze

Il codice di Alpine Earth 3D scritto in questo repository è distribuito con licenza **MIT** (file `LICENSE`).

**L'app MapLibre pubblicata (`index.html`) è distribuita con licenza GPL-2.0** (testo in `licenses/GPL-2.0.txt`), perché
include [`@openmeteo/weather-map-layer`](https://github.com/open-meteo/weather-map-layer) e
[`@openmeteo/file-reader`](https://github.com/open-meteo/typescript-omfiles), entrambe `GPL-2.0-only`, usate per le
mappe meteo (`src/weather/`). Chi ridistribuisce l'app compilata deve rispettare la GPL-2.0. Il codice sorgente
completo è in questo repository (le versioni esatte delle dipendenze sono in `package-lock.json`).

La pagina CesiumJS (`cesium.html`) non include quelle librerie e non cambia: resta MIT, con CesiumJS in Apache-2.0.

I dati mostrati hanno le proprie licenze, citate nell'app e in `SOURCES.md`.
