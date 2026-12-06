// Verifica visiva automatica: apre l'app, attende il caricamento completo,
// salva screenshot e misure in ./screenshots (ignorata da Git).
// Uso: `npm run dev` in un altro terminale, poi `npm run smoke`.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

// hash MapLibre: #zoom/lat/lng/bearing/pitch
const views = [
  { name: 'sella-hd', hash: '#12.6/46.5085/11.8063/-25/62', terrain: 'hd' },
  { name: 'sassolungo-hd', hash: '#15/46.5290/11.7330/-60/70', terrain: 'hd' },
  { name: 'selva-hd', hash: '#16.8/46.5555/11.7620/150/68', terrain: 'hd' },
  { name: 'selva-mapterhorn', hash: '#16.8/46.5555/11.7620/150/68', terrain: 'mapterhorn' },
  { name: 'pordoi-hd', hash: '#16.6/46.4975/11.8095/40/66', terrain: 'hd' },
  { name: 'pordoi-mapterhorn', hash: '#16.6/46.4975/11.8095/40/66', terrain: 'mapterhorn' },
  { name: 'canazei-hd', hash: '#15.5/46.4766/11.7700/10/60', terrain: 'hd' },
];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => m.type() !== 'debug' && logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const failed = [];
page.on('requestfailed', (r) => failed.push(`${r.failure()?.errorText} ${r.url()}`));
page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));

const idle = () =>
  page.waitForFunction(() => window.__map?.loaded() && window.__map.areTilesLoaded(), null, { timeout: 180_000, polling: 500 });

const report = [];
for (const v of views) {
  await page.goto(BASE);
  await page.evaluate((terrain) => {
    const s = JSON.parse(localStorage.getItem('ae3d-state-v2') ?? '{}');
    localStorage.setItem('ae3d-state-v2', JSON.stringify({ ...s, terrain, exaggeration: 1, stats: true }));
  }, v.terrain);
  const t0 = Date.now();
  await page.goto(BASE + v.hash);
  await page.reload({ waitUntil: 'load' });
  await idle();
  const loadMs = Date.now() - t0;
  const orbitFps = await page.evaluate(
    () =>
      new Promise((res) => {
        const m = window.__map;
        let frames = 0;
        const on = () => frames++;
        m.on('render', on);
        m.easeTo({ bearing: m.getBearing() + 45, duration: 3000, easing: (t) => t });
        setTimeout(() => {
          m.off('render', on);
          m.jumpTo({ bearing: m.getBearing() - 45 });
          res(frames / 3);
        }, 3100);
      }),
  );
  await idle();
  await page.waitForTimeout(1500);
  const data = await page.evaluate(() => ({
    elev: window.__map.queryTerrainElevation(window.__map.getCenter()),
    hdTiles: window.__hd.builtTiles(),
    hdAvgMs: Math.round(window.__hd.averageBuildMs()),
    info: [...document.querySelectorAll('.info-cell')].map((c) => c.innerText.replace(/\n/g, ' | ')),
    notices: [...document.querySelectorAll('.notice')].map((n) => n.textContent),
  }));
  await page.screenshot({ path: `${OUT}/${v.name}.png` });
  report.push({ view: v.name, terrain: v.terrain, loadMs, orbitFps: Math.round(orbitFps), ...data });
  console.log(JSON.stringify(report.at(-1)));
}

// Interfaccia: pannello Livelli aperto e menu dei luoghi
await page.click('.layers-btn');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/ui-layers.png` });
await page.click('.layers-btn');
await page.click('.place-button');
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/ui-places.png` });

const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
const httpErrors = failed.filter((f) => !f.startsWith('net::ERR_ABORTED'));
writeFileSync(`${OUT}/report.json`, JSON.stringify({ date: new Date().toISOString(), renderer, report, httpErrors, failed, logs }, null, 2));
console.log('renderer:', renderer);
console.log('HTTP errors / failures (excluding aborts):', httpErrors.length, httpErrors.slice(0, 8));
console.log('console:', logs.slice(0, 12));
await browser.close();
