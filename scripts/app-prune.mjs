// Prima di `cap sync`: toglie dal pacchetto dell'app il prototipo CesiumJS, che nell'app non si apre.
import { readdirSync, rmSync } from 'node:fs';

rmSync('dist/cesium', { recursive: true, force: true });
rmSync('dist/cesium.html', { force: true });
for (const f of readdirSync('dist/assets')) if (/^cesium-.*\.(js|css)$/.test(f)) rmSync(`dist/assets/${f}`);
