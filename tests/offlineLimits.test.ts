import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDownload, type DownloadPlan, type PlannedSource } from '../src/offline/download';
import { cappedMaxZoom, countTiles, HOST_LIMITS, PLAN_BYTES_SHARE, type DownloadSource, type LngLatBox } from '../src/offline/tiles';

const OFM = HOST_LIMITS['tiles.openfreemap.org'];
const names: DownloadSource = { id: 'labels', kind: 'url', template: 'https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf', minzoom: 0, maxzoom: 14, tileSize: 512 };
// Circa 150 × 110 km: Trentino-Alto Adige.
const BIG: LngLatBox = [10.5, 46.0, 12.5, 47.0];

describe('OpenFreeMap offline limits', () => {
  it('lowers the max zoom until tiles and estimated bytes fit', () => {
    expect(countTiles(names, BIG, 14)).toBeGreaterThan(OFM.maxTiles);
    const top = cappedMaxZoom(names, BIG, 14, 50_000, OFM, 4);
    expect(top).not.toBeNull();
    const n = countTiles({ ...names, maxzoom: top! }, BIG, 14);
    expect(n + 4).toBeLessThanOrEqual(OFM.maxTiles);
    expect(n * 50_000).toBeLessThanOrEqual(OFM.maxBytes * PLAN_BYTES_SHARE);
    // Un livello in più non ci starebbe.
    const more = countTiles({ ...names, maxzoom: top! + 1 }, BIG, 14);
    expect(more + 4 > OFM.maxTiles || more * 50_000 > OFM.maxBytes * PLAN_BYTES_SHARE).toBe(true);
  });

  it('small areas keep full detail; impossible budgets give null', () => {
    const small: LngLatBox = [11.8, 46.5, 11.82, 46.51];
    expect(cappedMaxZoom(names, small, 14, 50_000, OFM)).toBe(14);
    expect(cappedMaxZoom(names, BIG, 14, 1e9, OFM)).toBeNull();
  });
});

describe('download concurrency per host', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('never has more than 4 OpenFreeMap requests in flight and stops past 50 MB', async () => {
    let inFlight = 0;
    let peak = 0;
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls++;
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 400));
      inFlight--;
      // Tessere da 20 MB: dopo 3 si supera il limite di 50 MB.
      return new Response(new Uint8Array(20_000_000));
    });
    const src: PlannedSource = { ...names, maxzoom: 10, label: 'Nomi', count: 0, avgBytes: 1 };
    const box: LngLatBox = [11.0, 46.0, 12.5, 47.0];
    src.count = countTiles(src, box, 10);
    const plan: DownloadPlan = { box, mapZoom: 10, sources: [src], glyphs: [], total: src.count, estimatedBytes: 0 };
    const res = await runDownload(plan, { hd: () => undefined }, new AbortController().signal, () => {});
    expect(src.count).toBeGreaterThan(8);
    expect(peak).toBeLessThanOrEqual(OFM.maxParallel);
    expect(peak).toBeGreaterThan(1);
    // Al più le richieste già partite quando si è superato il limite.
    expect(calls).toBeLessThanOrEqual(3 + OFM.maxParallel);
    expect(res.failed).toBe(src.count - calls);
  });
});

describe('download with cascading imagery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not request Sentinel-2 tiles where AGEA covers them', async () => {
    const { CascadeTiles, cascadeUrl } = await import('../src/map/cascade');
    const { imageryById } = await import('../src/config/sources');
    const hosts: Record<string, number> = {};
    // AGEA risponde JPEG (opaca) ovunque.
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const host = new URL(String(input)).host;
      hosts[host] = (hosts[host] ?? 0) + 1;
      return new Response(new Uint8Array([0xff, 0xd8, 0, 0]), { status: 200 });
    });
    const base = { minzoom: 0, maxzoom: 12, tileSize: 256, count: 0, avgBytes: 0 };
    const s2: PlannedSource = { ...base, id: 's2cloudless-2024', label: 'S2', kind: 'cascade', template: cascadeUrl('s2cloudless-2024', ['agea-2023']) };
    const agea: PlannedSource = { ...base, id: 'agea-2023', label: 'AGEA', kind: 'cascade', template: cascadeUrl('agea-2023', []), bounds: [6.6, 35.4, 18.6, 47.1] };
    const box: LngLatBox = [11.0, 46.0, 11.2, 46.1];
    for (const s of [s2, agea]) s.count = countTiles(s, box, 12);
    const plan: DownloadPlan = { box, mapZoom: 12, sources: [s2, agea], glyphs: [], total: s2.count + agea.count, estimatedBytes: 0 };
    const cascade = new CascadeTiles((id) => imageryById(id));
    const res = await runDownload(plan, { hd: () => undefined, cascade }, new AbortController().signal, () => {});
    expect(res.failed).toBe(0);
    // Più le poche richieste di controllo alle antenate (src/map/cascade.ts, PROBE_LEVELS).
    expect(hosts['geoportale.agea.gov.it']).toBeGreaterThanOrEqual(agea.count);
    expect(hosts['geoportale.agea.gov.it']).toBeLessThanOrEqual(agea.count + 4);
    expect(hosts['tiles.maps.eox.at']).toBeUndefined();
    expect(cascade.skipped).toBe(s2.count);
  });
});
