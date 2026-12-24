// Confini delle micro-regioni del bollettino Euregio (EAWS, CC0): scaricati, filtrati e semplificati in
// public/avalanche/euregio.geojson. Uso: node scripts/avalanche-regions.mjs
import { writeFileSync } from 'node:fs';

const BASE = 'https://gitlab.com/eaws/eaws-regions/-/raw/master/public/micro-regions';
const TOL = 0.0007; // gradi, circa 60–80 m

function simplify(c) {
  const k = Math.cos((c[0][1] * Math.PI) / 180);
  const keep = new Set([0, c.length - 1]);
  const stack = [[0, c.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const dx = (c[b][0] - c[a][0]) * k;
    const dy = c[b][1] - c[a][1];
    const len = dx * dx + dy * dy;
    let max = TOL;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = (c[i][0] - c[a][0]) * k;
      const py = c[i][1] - c[a][1];
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > max) [max, at] = [d, i];
    }
    if (at >= 0) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return [...keep].sort((x, y) => x - y).map((i) => [+c[i][0].toFixed(4), +c[i][1].toFixed(4)]);
}

const ring = (r) => {
  // Anello chiuso: si semplifica in due metà, altrimenti estremi coincidenti.
  const mid = Math.floor(r.length / 2);
  return [...simplify(r.slice(0, mid + 1)), ...simplify(r.slice(mid)).slice(1)];
};

const features = [];
for (const area of ['AT-07', 'IT-32-BZ', 'IT-32-TN']) {
  const res = await fetch(`${BASE}/${area}_micro-regions.geojson.json`, { headers: { 'User-Agent': 'alpine-earth-3d (build)' } });
  if (!res.ok) throw new Error(`${area}: HTTP ${res.status}`);
  for (const f of (await res.json()).features) {
    if (f.properties.end_date) continue; // zona non più in uso
    const g = f.geometry;
    const coordinates = g.type === 'Polygon' ? g.coordinates.map(ring) : g.coordinates.map((p) => p.map(ring));
    features.push({ type: 'Feature', properties: { id: f.properties.id }, geometry: { type: g.type, coordinates } });
  }
}
writeFileSync('public/avalanche/euregio.geojson', JSON.stringify({ type: 'FeatureCollection', features }));
console.log(features.length, 'zone');
