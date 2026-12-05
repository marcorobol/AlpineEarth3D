// Verifica visiva automatica: apre l'app, attende il caricamento completo,
// salva screenshot e misure in ./screenshots (ignorata da Git).
// Uso: npm run dev (in un altro terminale), poi `npm run smoke`.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const views = [
  { name: 'sella-start', hash: '' },
  { name: 'sassolungo-close', hash: '#15/46.5290/11.7330/-60/70' },
  { name: 'piz-boe-top', hash: '#16/46.5085/11.8285/0/0' },
  { name: 'canazei-tn-ortho', hash: '#16.5/46.4766/11.7700/0/45' },
];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const failed = [];
page.on('requestfailed', (r) => failed.push(`${r.failure()?.errorText} ${r.url()}`));
page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

const report = [];
for (const v of views) {
  const t0 = Date.now();
  await page.goto(BASE + v.hash, { waitUntil: 'load' });
  if (v.hash) await page.reload({ waitUntil: 'load' }); // hash-only change does not reload
  await page.waitForFunction(() => window.__map?.loaded() && window.__map.areTilesLoaded(), null, { timeout: 120_000, polling: 500 });
  const loadMs = Date.now() - t0;
  // FPS durante un'orbita di 3 s
  const orbit = await page.evaluate(() => new Promise((res) => {
    const m = window.__map; let frames = 0; const on = () => frames++;
    m.on('render', on);
    m.easeTo({ bearing: m.getBearing() + 60, duration: 3000, easing: (t) => t });
    setTimeout(() => { m.off('render', on); res(frames / 3); }, 3000);
  }));
  await page.waitForFunction(() => window.__map.areTilesLoaded(), null, { timeout: 120_000, polling: 500 });
  await page.evaluate(() => window.__map.easeTo({ bearing: window.__map.getBearing() - 60, duration: 0 }));
  await page.waitForFunction(() => window.__map.areTilesLoaded(), null, { timeout: 120_000, polling: 500 });
  await page.waitForTimeout(1000);
  const stats = await page.evaluate(() => ({
    elev: window.__map.queryTerrainElevation(window.__map.getCenter()),
    zoom: window.__map.getZoom(),
    banner: document.querySelector('.banner')?.hidden ? null : document.querySelector('.banner')?.textContent,
  }));
  await page.screenshot({ path: `${OUT}/${v.name}.png` });
  report.push({ view: v.name, loadMs, orbitFps: Math.round(orbit), ...stats });
  console.log(JSON.stringify(report.at(-1)));
}
const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
writeFileSync(`${OUT}/report.json`, JSON.stringify({ date: new Date().toISOString(), renderer, report, failed, logs }, null, 2));
console.log('renderer:', renderer);
console.log('failed requests:', failed.length, failed.slice(0, 10));
console.log('console:', logs.filter((l) => !l.startsWith('[debug]')).slice(0, 15));
await browser.close();
