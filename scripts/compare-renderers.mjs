// Confronto MapLibre ↔ CesiumJS sulle stesse viste e con lo stesso DEM HD (richiede `npm run dev`).
// Uso: node scripts/compare-renderers.mjs  → screenshots/compare-*.png e screenshots/compare.json
// Misure: passo della mesh 3D al centro e in primo piano (90% dell'altezza), tessere,
// frame/s in orbita (rendering software: solo confronto relativo), memoria JS, tempo di caricamento.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });
const views = [
  { name: 'pordoi', hash: '#16.6/46.4975/11.8095/40/66' }, // Trentino LiDAR 0,5 m (area di prova)
  { name: 'selva', hash: '#16.8/46.5555/11.7620/150/68' }, // Alto Adige 0,5 m
  { name: 'sassolungo', hash: '#15/46.5290/11.7330/-60/70' }, // Alto Adige 2,5 m
  { name: 'sella', hash: '#12.6/46.5085/11.8063/-25/62' }, // panoramica
];
const runs = [
  { renderer: 'maplibre', path: '' },
  { renderer: 'cesium-129', path: 'cesium.html?m=129' },
  { renderer: 'cesium-257', path: 'cesium.html?m=257' },
];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
const report = [];
for (const v of views)
  for (const r of runs) try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (res) => res.status() >= 400 && errors.push(`${res.status()} ${res.url().slice(0, 120)}`));
    if (r.renderer === 'maplibre') {
      await page.goto(BASE);
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('ae3d-state-v2') ?? '{}');
        localStorage.setItem('ae3d-state-v2', JSON.stringify({ ...s, terrain: 'hd', hillshade: false, stats: false }));
      });
    }
    const t0 = Date.now();
    await page.goto(BASE + r.path + v.hash);
    if (r.renderer === 'maplibre')
      await page.waitForFunction(() => window.__map?.loaded() && window.__map.areTilesLoaded(), null, { timeout: 240_000, polling: 500 });
    else {
      await page.waitForFunction(() => window.__stats, null, { timeout: 120_000 });
      // terreno e immagini caricati, stabili per 2 s
      await page.waitForFunction(
        () => {
          const ok = window.__stats().tilesLoaded;
          window.__okSince = ok ? (window.__okSince ?? Date.now()) : undefined;
          return ok && Date.now() - window.__okSince > 2000;
        },
        null,
        { timeout: 240_000, polling: 500 },
      );
    }
    const loadMs = Date.now() - t0;
    await page.waitForTimeout(1000);
    // Cesium ridisegna di continuo: in rendering software lo screenshot può attendere a lungo.
    if (r.renderer !== 'maplibre') await page.evaluate(() => (window.__viewer.scene.requestRenderMode = true));
    await page.screenshot({ path: `${OUT}/compare-${v.name}-${r.renderer}.png`, timeout: 120_000 }).catch((e) => errors.push(`screenshot: ${e.message.split('\n')[0]}`));
    if (r.renderer !== 'maplibre') await page.evaluate(() => (window.__viewer.scene.requestRenderMode = false));
    const m = await page.evaluate(async (renderer) => {
      const H = innerHeight, W = innerWidth;
      let mesh;
      if (renderer === 'maplibre') {
        const map = window.__map;
        const tiles = map.terrain.tileManager.getRenderableTiles().map((t) => t.tileID.canonical);
        const at = (x, y) => {
          const ll = map.unproject([x, y]);
          let best = null;
          for (const c of tiles) {
            const n = 2 ** c.z;
            const tx = Math.floor(((ll.lng + 180) / 360) * n);
            const ty = Math.floor(((1 - Math.log(Math.tan(Math.PI / 4 + (ll.lat * Math.PI) / 360)) / Math.PI) / 2) * n);
            if (tx === c.x && ty === c.y && (!best || c.z > best.z)) best = c;
          }
          // MapLibre 6: 128 × 128 celle per tessera di terreno
          return best && { level: best.z, cellM: (40075016.686 * Math.cos((ll.lat * Math.PI) / 180)) / 2 ** best.z / 128 };
        };
        mesh = { centre: at(W / 2, H / 2), foreground: at(W / 2, H * 0.9), tilesRendered: tiles.length };
      } else {
        const s = window.__stats();
        mesh = { centre: s.centre, foreground: s.foreground, tilesRendered: s.tilesRendered, hdTiles: s.hdTiles, hdAvgMs: s.hdAvgMs };
      }
      // orbita di 3 s: frame effettivamente disegnati
      const frames = await new Promise((resolve) => {
        let n = 0;
        const t0 = performance.now();
        const step = () => {
          const t = performance.now() - t0;
          if (renderer === 'maplibre') window.__map.setBearing(window.__map.getBearing() + 0.5);
          else {
            // orbita attorno alla verticale del punto al centro (asse geocentrico normalizzato)
            const sc = window.__viewer.scene, c = sc.canvas;
            if (!window.__axis) {
              const ray = sc.camera.getPickRay({ x: c.clientWidth / 2, y: c.clientHeight / 2 });
              const p = ray && sc.globe.pick(ray, sc);
              const l = p ? Math.hypot(p.x, p.y, p.z) : 0;
              window.__axis = p ? { x: p.x / l, y: p.y / l, z: p.z / l } : null;
            }
            if (window.__axis) sc.camera.rotate(window.__axis, 0.0087);
          }
          n++;
          if (t < 3000) requestAnimationFrame(step);
          else resolve(n / (t / 1000));
        };
        requestAnimationFrame(step);
      });
      const mem = performance.memory?.usedJSHeapSize;
      return { ...mesh, orbitFps: +frames.toFixed(1), jsHeapMB: mem ? Math.round(mem / 2 ** 20) : null };
    }, r.renderer);
    const row = { view: v.name, renderer: r.renderer, loadMs, ...m, errors: errors.slice(0, 5) };
    console.log(JSON.stringify(row));
    report.push(row);
    await page.close();
  } catch (e) {
    console.log(JSON.stringify({ view: v.name, renderer: r.renderer, failed: String(e.message).split('\n')[0] }));
  }
writeFileSync(`${OUT}/compare.json`, JSON.stringify(report, null, 2));
await browser.close();
