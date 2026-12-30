# Licenze

Copyright (C) 2026 Marco Robol.

Il codice di Alpine Earth 3D è software libero: si può ridistribuire e modificare secondo la **GNU General Public
License, versione 2 o (a scelta) qualunque versione successiva** (`GPL-2.0-or-later`, testo della versione 2 in
`LICENSE`). È distribuito senza alcuna garanzia, nemmeno implicita di commerciabilità o idoneità a uno scopo.

**L'app MapLibre pubblicata (`index.html`) vale come GPL-2.0**, senza «o successive», perché include
[`@openmeteo/weather-map-layer`](https://github.com/open-meteo/weather-map-layer), `GPL-2.0`, usata per le mappe meteo
(`src/weather/`) insieme a [`@openmeteo/file-reader`](https://github.com/open-meteo/typescript-omfiles) (MIT, che
legge il formato `om` di Open-Meteo). Chi la ridistribuisce deve rispettare la GPL-2.0. Il codice sorgente completo è
in questo repository (le versioni esatte delle dipendenze sono in `package-lock.json`).

La pagina CesiumJS (`cesium.html`) non include quelle librerie. CesiumJS è in Apache-2.0, compatibile con la GPL
versione 3: quella pagina si distribuisce scegliendo la versione 3, come «o successive» consente.

Le versioni pubblicate fino alla 0.16.0 restano disponibili anche con la licenza MIT con cui sono uscite.

Due dipendenze di `geotiff` con licenza Apache-2.0, incompatibile con la GPL-2.0 (`lerc`, `web-worker`), non entrano
nella build: l'app non le usa (`scripts/vite/licenses.ts`). La build genera `licenses.txt` con la GPL-2.0 e gli avvisi
di copyright delle librerie, raggiungibile dal Menu.

I dati mostrati hanno le proprie licenze, citate nell'app e in `SOURCES.md`.
