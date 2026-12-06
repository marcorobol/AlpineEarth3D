// Confronto quantitativo tra strati DEM HD nel browser (richiede `npm run dev`).
// Uso: node scripts/measure-dem.mjs [idStrato=tn-dtm-05] [idRiferimento=mapterhorn]
// Misura: scarto verticale (media, RMS), allineamento orizzontale (ricerca dello
// spostamento che minimizza l'RMS a z16) e dettaglio (RMS delle differenze seconde a z18).
import { chromium } from 'playwright';

const BASE = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173/';
const [A = 'tn-dtm-05', B = 'mapterhorn'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto(BASE + '#14/46.5/11.81/0/0');
await page.waitForFunction(() => window.__hd, null, { timeout: 60_000 });
const out = await page.evaluate(async ([A, B]) => {
  const meta = await (await fetch('/local-dem/tn-dtm-05/metadata.json')).json();
  const la = window.__hd.layers.find((l) => l.id === A);
  const lb = window.__hd.layers.find((l) => l.id === B);
  if (!la || !lb) return { error: `strati: ${window.__hd.layers.map((l) => l.id)}` };
  const n = 256;
  const HALF = 20037508.342789244;
  const sampleTile = (l, z, x, y) => {
    const size = (2 * HALF) / 2 ** z;
    const minX = -HALF + x * size, maxY = HALF - y * size;
    return l.sampleBox({ minX, maxX: minX + size, minY: maxY - size, maxY }, n, z);
  };
  const stats = (z, keys) => keys.map((k) => k.split('/').map(Number)).map(([x, y]) => ({ z, x, y }));
  // z16: tessere interne (tutte valide)
  const z16 = stats(16, meta.index['16']);
  const shifts = new Map();
  let sum = 0, sum2 = 0, cnt = 0, tiles16 = 0;
  for (const t of z16) {
    const [a, b] = await Promise.all([sampleTile(la, 16, t.x, t.y), sampleTile(lb, 16, t.x, t.y)]);
    if (!a || !b) continue;
    let ok = 0;
    for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) ok++;
    if (ok < a.length * 0.99) continue;
    tiles16++;
    for (let i = 0; i < a.length; i++) {
      const d = a[i] - b[i];
      sum += d; sum2 += d * d; cnt++;
    }
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        let s = 0, s2 = 0, c = 0;
        for (let j = 8; j < n - 8; j++)
          for (let i = 8; i < n - 8; i++) {
            const d = a[(j + dy) * n + i + dx] - b[j * n + i];
            if (!Number.isFinite(d)) continue;
            s += d; s2 += d * d; c++;
          }
        const k = `${dx},${dy}`;
        const p = shifts.get(k) ?? { s: 0, s2: 0, c: 0 };
        p.s += s; p.s2 += s2; p.c += c;
        shifts.set(k, p);
      }
  }
  const rmsShift = [...shifts].map(([k, p]) => ({ k, sd: Math.sqrt(p.s2 / p.c - (p.s / p.c) ** 2) })).sort((u, v) => u.sd - v.sd);
  // z18: dettaglio
  const z18 = stats(18, meta.index['18']).filter((_, i) => i % 7 === 0);
  const rough = { a: [0, 0], b: [0, 0] };
  for (const t of z18) {
    const [a, b] = await Promise.all([sampleTile(la, 18, t.x, t.y), sampleTile(lb, 18, t.x, t.y)]);
    if (!a || !b) continue;
    for (const [arr, r] of [[a, rough.a], [b, rough.b]])
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const v = 4 * arr[j * n + i] - arr[j * n + i - 1] - arr[j * n + i + 1] - arr[(j - 1) * n + i] - arr[(j + 1) * n + i];
          if (Number.isFinite(v)) { r[0] += v * v; r[1]++; }
        }
  }
  const mean = sum / cnt;
  return {
    pair: `${A} − ${B}`,
    z16Tiles: tiles16,
    meanDiffM: +mean.toFixed(3),
    rmsDiffM: +Math.sqrt(sum2 / cnt).toFixed(3),
    sdDiffM: +Math.sqrt(sum2 / cnt - mean * mean).toFixed(3),
    pixelM_z16: +(40075016.7 / 2 ** 16 / n * Math.cos(46.5 * Math.PI / 180)).toFixed(2),
    bestShiftsPx: rmsShift.slice(0, 4).map((s) => `${s.k}: ${s.sd.toFixed(3)} m`),
    zeroShiftSd: rmsShift.find((s) => s.k === '0,0').sd.toFixed(3),
    z18Tiles: z18.length,
    roughnessA: +Math.sqrt(rough.a[0] / rough.a[1]).toFixed(4),
    roughnessB: +Math.sqrt(rough.b[0] / rough.b[1]).toFixed(4),
  };
}, [A, B]);
console.log(JSON.stringify(out, null, 2));
await browser.close();
