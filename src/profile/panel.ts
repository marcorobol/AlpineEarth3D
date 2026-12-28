/**
 * Profilo altimetrico dell'itinerario o della traccia scelta, con la pendenza del terreno e i tratti che ricadono nelle
 * situazioni del bollettino valanghe Euregio. Non è un indice di rischio.
 */
import * as maplibregl from 'maplibre-gl';
import { BULLETIN_SITE, BULLETIN_URL, expired, parseBulletin, REGIONS_FILE, type RegionReport } from '../avalanche/bulletin';
import type { HdDem } from '../dem/hdDem';
import { lngLatTo3857 } from '../lib/mercator';
import { terrainAt, type PointTerrain } from '../map/pointInfo';
import { h, svg } from '../ui/dom';
import { CRITICAL_SLOPE, criticalProblems } from './critical';
import { chain, climb, lineLength, resample, type Along, type Line } from './geometry';

const Z = 15;
const LAYER = 'route-critical';
const W = 320;
const H = 110;

export type Sample = Along & PointTerrain & { problems: string[] };

/** Blocco «salva la mappa per l'offline» del percorso (main.ts, src/offline/route.ts). */
export type OfflineBlock = (lines: Line[]) => HTMLElement;

let setup: { map: maplibregl.Map; dem: HdDem; offline?: OfflineBlock } | undefined;
let current = 0;
let marker: maplibregl.Marker | undefined;

export function initRouteProfile(map: maplibregl.Map, dem: HdDem, offline?: OfflineBlock): void {
  setup = { map, dem, offline };
}

export function clearRouteProfile(): void {
  current++;
  marker?.remove();
  marker = undefined;
  const map = setup?.map;
  if (map?.getLayer(LAYER)) map.removeLayer(LAYER);
  if (map?.getSource(LAYER)) map.removeSource(LAYER);
}

let bulletin: { at: number; reports: Promise<{ regions: GeoJSON.FeatureCollection; reports: Map<string, RegionReport> }> } | undefined;

function loadBulletin() {
  if (!bulletin || Date.now() - bulletin.at > 15 * 60_000) {
    const reports = Promise.all([
      fetch(`${import.meta.env.BASE_URL}${REGIONS_FILE}`).then((r) => r.json() as Promise<GeoJSON.FeatureCollection>),
      fetch(BULLETIN_URL, { cache: 'no-store', signal: AbortSignal.timeout(20_000) }).then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return parseBulletin(await r.json());
      }),
    ]).then(([regions, map]) => ({ regions, reports: map }));
    bulletin = { at: Date.now(), reports };
    reports.catch(() => (bulletin = undefined));
  }
  return bulletin.reports;
}

export function inPolygon([x, y]: [number, number], g: GeoJSON.Geometry): boolean {
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polygons.some((rings) => {
    let inside = false;
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    return inside;
  });
}

async function sample(dem: HdDem, points: Along[]): Promise<(Along & PointTerrain)[]> {
  const half = Math.PI * 6378137;
  const tile = (2 * half) / 2 ** Z;
  const tiles = new Map<string, Promise<Float32Array | null>>();
  return Promise.all(
    points.map(async (p) => {
      const [mx, my] = lngLatTo3857(p.at[0], p.at[1]);
      const tx = (mx + half) / tile;
      const ty = (half - my) / tile;
      const key = `${Math.floor(tx)}/${Math.floor(ty)}`;
      let heights = tiles.get(key);
      if (!heights) tiles.set(key, (heights = dem.pixelHeights(Z, Math.floor(tx), Math.floor(ty)).catch(() => null)));
      const grid = await heights;
      const cellM = (tile / 256) * Math.cos((p.at[1] * Math.PI) / 180);
      return { ...p, ...(grid ? terrainAt(grid, 256, Math.floor((tx % 1) * 256), Math.floor((ty % 1) * 256), cellM) : { elevation: null, slope: null, aspect: null }) };
    }),
  );
}

const slopeColor = (slope: number | null): string => (slope === null || slope < CRITICAL_SLOPE ? '#5b6b7a' : slope < 40 ? '#f08c1a' : '#7b2fbf');
const num = (v: number): string => Math.round(v).toLocaleString('it-IT');

/** Profilo come SVG: linea colorata con la pendenza del terreno, sotto i tratti critici in rosso. */
export function profileSvg(samples: Sample[]): string {
  const known = samples.filter((s) => s.elevation !== null);
  const lo = Math.min(...known.map((s) => s.elevation!));
  const hi = Math.max(...known.map((s) => s.elevation!));
  const total = samples[samples.length - 1].d || 1;
  const x = (d: number): string => ((d / total) * W).toFixed(1);
  const y = (e: number): string => (4 + (1 - (e - lo) / Math.max(1, hi - lo)) * (H - 18)).toFixed(1);
  // Pochi tracciati lunghi (uno per colore), non uno per campione: con migliaia di elementi il browser componeva male la pagina.
  let area = '';
  const lines = new Map<string, string>();
  let marks = '';
  let open = false;
  let last = '';
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (a.elevation === null || b.elevation === null) {
      if (open) area += `L${x(a.d)} ${H - 12}Z`;
      open = false;
      last = '';
      continue;
    }
    if (!open) area += `M${x(a.d)} ${H - 12}L${x(a.d)} ${y(a.elevation)}`;
    open = true;
    area += `L${x(b.d)} ${y(b.elevation)}`;
    const color = slopeColor(b.slope);
    lines.set(color, `${lines.get(color) ?? ''}${color === last ? '' : `M${x(a.d)} ${y(a.elevation)}`}L${x(b.d)} ${y(b.elevation)}`);
    last = color;
    if (b.problems.length) marks += `M${x(a.d)} ${H - 10}h${Math.max(1.2, ((b.d - a.d) / total) * W).toFixed(1)}v8h-${Math.max(1.2, ((b.d - a.d) / total) * W).toFixed(1)}z`;
  }
  if (open) area += `L${x(samples[samples.length - 1].d)} ${H - 12}Z`;
  const strokes = [...lines].map(([color, d]) => `<path d="${d}" stroke="${color}"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Profilo altimetrico da ${num(lo)} a ${num(hi)} metri"><path d="${area}" fill="rgba(91,107,122,0.14)"/><g fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${strokes}</g><path d="${marks}" fill="#d6162a"/><line class="cursor" x1="-1" x2="-1" y1="0" y2="${H}" stroke="#1d2a36" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Tratti consecutivi di campioni critici, come linee da disegnare sulla mappa. */
export function criticalLines(samples: Sample[]): Line[] {
  const out: Line[] = [];
  let open: Line | null = null;
  for (let i = 1; i < samples.length; i++) {
    if (!samples[i].problems.length) {
      open = null;
      continue;
    }
    if (!open) out.push((open = [samples[i - 1].at]));
    open.push(samples[i].at);
  }
  return out;
}

/** Aggiunge alla scheda il profilo del percorso dato da `lines` (una o più catene: si usa la più lunga). */
export function addRouteProfile(content: HTMLElement, lines: () => Promise<Line[]>, before: Element | null = null): void {
  if (!setup) return;
  const box = h('div', { class: 'route-profile' }, [h('div', { class: 'route-profile-note' }, ['Calcolo il profilo…'])]);
  content.insertBefore(box, before);
  const mine = ++current;
  void fill(box, lines, mine).catch(() => {
    if (mine === current) box.replaceChildren(h('div', { class: 'route-profile-note' }, ['Profilo non disponibile ora.']));
  });
}

async function fill(box: HTMLElement, lines: () => Promise<Line[]>, mine: number): Promise<void> {
  const { map, dem, offline } = setup!;
  const chains = chain(await lines());
  if (!chains.length) throw new Error('nessuna geometria');
  let raw = await sample(dem, resample(chains[0]));
  const known = raw.filter((s) => s.elevation !== null);
  if (!known.length) throw new Error('nessuna quota');
  // Si legge in salita: la partenza è l'estremo più basso.
  if (known[0].elevation! > known[known.length - 1].elevation!) {
    const total = raw[raw.length - 1].d;
    raw = raw.map((s) => ({ ...s, d: total - s.d })).reverse();
  }

  let note = 'Bollettino valanghe non disponibile ora.';
  let zones: (RegionReport | undefined)[] = raw.map(() => undefined);
  try {
    const { regions, reports } = await loadBulletin();
    const found = new Map<string, boolean>();
    let last: GeoJSON.Feature | undefined;
    zones = raw.map((s) => {
      if (!last || !inPolygon(s.at, last.geometry)) last = regions.features.find((f) => inPolygon(s.at, f.geometry));
      const report = last ? reports.get(String(last.properties?.id)) : undefined;
      if (report) found.set(report.id, !expired(report, Date.now()));
      return report && !expired(report, Date.now()) ? report : undefined;
    });
    note = !found.size ? 'Fuori dalle zone del bollettino Euregio (Trentino, Alto Adige, Tirolo): nessun confronto.' : ![...found.values()].some(Boolean) ? 'Nessun bollettino in corso di validità: nessun confronto.' : '';
  } catch {
    // Resta la nota: il profilo si mostra lo stesso.
  }
  if (mine !== current) return;
  const samples: Sample[] = raw.map((s, i) => ({ ...s, problems: criticalProblems(s, zones[i]) }));

  const ele = samples.flatMap((s) => (s.elevation === null ? [] : [s.elevation]));
  const { up, down } = climb(ele);
  const total = samples[samples.length - 1].d;
  const step = total / Math.max(1, samples.length - 1);
  const steep = samples.filter((s) => (s.slope ?? 0) >= CRITICAL_SLOPE).length * step;
  const critical = samples.filter((s) => s.problems.length);
  const problems = [...new Set(critical.flatMap((s) => s.problems))];
  const cursorText = h('div', { class: 'route-profile-cursor' }, ['Tocca il grafico per leggere un punto.']);
  const chart = h('div', { class: 'route-profile-chart' }, [svg(profileSvg(samples))]);
  const move = (e: PointerEvent): void => {
    const r = chart.getBoundingClientRect();
    const d = Math.min(total, Math.max(0, ((e.clientX - r.left) / r.width) * total));
    const s = samples[Math.round(d / step)] ?? samples[samples.length - 1];
    chart.querySelector('.cursor')?.setAttribute('x1', String((s.d / total) * W));
    chart.querySelector('.cursor')?.setAttribute('x2', String((s.d / total) * W));
    cursorText.textContent = [`km ${(s.d / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })}`, s.elevation === null ? '' : `${num(s.elevation)} m`, s.slope === null ? '' : `pendio ${Math.round(s.slope)}°`, ...s.problems].filter(Boolean).join(' · ');
    marker ??= new maplibregl.Marker({ element: h('div', { class: 'profile-dot' }) }).setLngLat(s.at).addTo(map);
    marker.setLngLat(s.at);
  };
  chart.addEventListener('pointerdown', move);
  chart.addEventListener('pointermove', move);

  const length = (lineLength(chains[0]) / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 });
  box.replaceChildren(
    h('div', { class: 'route-profile-stats' }, [`${length} km · +${num(up)} m −${num(down)} m · ${num(Math.min(...ele))}–${num(Math.max(...ele))} m`]),
    chart,
    cursorText,
    h('div', { class: 'route-profile-key' }, [h('i', { style: 'background:#f08c1a' }), `pendio 30–40°`, h('i', { style: 'background:#7b2fbf' }), 'oltre 40°', h('i', { style: 'background:#d6162a' }), 'critico per il bollettino', h('span', {}, [` · ${num(steep)} m oltre 30°`])]),
    h('div', { class: critical.length ? 'route-profile-alert' : 'route-profile-note' }, [
      note || (critical.length ? `${num(critical.length * step)} m del percorso su pendii che il bollettino indica: ${problems.join(', ')}.` : 'Nessun punto del percorso ricade nelle pendenze, esposizioni e quote indicate dal bollettino. Non vuol dire che sia sicuro.'),
    ]),
    h('div', { class: 'route-profile-note' }, [
      `Calcolato sul terreno sotto la traccia: non considera i pendii sopra, da cui una valanga può arrivare, né neve e vento del momento.${chains.length > 1 ? ' Profilo del ramo più lungo: le varianti non sono comprese.' : ''} `,
      h('a', { href: BULLETIN_SITE, target: '_blank', rel: 'noopener' }, ['Leggi il bollettino']),
      ' (CC BY 4.0).',
    ]),
    ...(offline ? [offline(chains)] : []),
  );

  const data: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: criticalLines(samples) } };
  if (critical.length && !map.getSource(LAYER)) {
    map.addSource(LAYER, { type: 'geojson', data });
    map.addLayer({ id: LAYER, type: 'line', source: LAYER, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d6162a', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 4, 15, 8] } });
  }
}
