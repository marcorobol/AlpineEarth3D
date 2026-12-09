import { describe, expect, it } from 'vitest';
import { cacheKey, isFresh, S2_RECENT_MAX_AGE_MS, TILE_CACHE, TILE_MAX_AGE_MS, tileRule, wantsFresh } from '../src/sw/policy';
import { TILE_CACHE_NAME } from '../src/offline/offline';

const NOW = Date.parse('2026-12-07T12:00:00Z');
const rule = (u: string) => tileRule(new URL(u), NOW);

describe('offline cache policy', () => {
  it('reload and no-cache bypass saved copies (replaced PMTiles archives), no-store does not', () => {
    expect(wantsFresh('reload')).toBe(true);
    expect(wantsFresh('no-cache')).toBe(true);
    expect(wantsFresh('default')).toBe(false);
    expect(wantsFresh('no-store')).toBe(false);
  });

  it('saves map tiles of every source', () => {
    for (const u of [
      'https://tiles.mapterhorn.com/14/8726/5833.webp',
      'https://single-archive-tiles.mapterhorn.com/coverage/10/545/364.mvt',
      'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/13/2917/4364.jpg',
      'https://geoservices9.civis.bz.it/geoserver/ows?service=WCS',
      'https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2023/ImageServer/tile/16/1/2',
      'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/16/1/2.jpeg',
      'https://wmtsod1.bayernwolke.de/wmts/by_dop/smerc/17/1/2',
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile',
      'https://tiles.openfreemap.org/planet',
      'https://alpine-earth-pat-proxy.alpine-earth.workers.dev/dem/tn-dsm-sella-1.pmtiles',
    ])
      expect(rule(u), u).toMatchObject({ maxAgeMs: TILE_MAX_AGE_MS });
    expect(rule('https://mapsneu.wien.gv.at/basemap/x/1/2/3.jpeg')).toMatchObject({ noCors404: true });
  });

  it('never saves search, catalogue, analytics or the AGEA web pages', () => {
    for (const u of [
      'https://photon.komoot.io/api/?q=sella',
      'https://catalogue.dataspace.copernicus.eu/stac/search',
      'https://static.cloudflareinsights.com/beacon.min.js',
      'https://geoportale.agea.gov.it/legal-notes',
      // Strava: configurazione e token dal Worker, attività dall'API (solo nel localStorage, al più 7 giorni).
      'https://alpine-earth-pat-proxy.alpine-earth.workers.dev/strava/config',
      'https://www.strava.com/api/v3/athlete/activities?per_page=200&page=1',
    ])
      expect(rule(u), u).toBeNull();
  });

  it('recent Sentinel-2 dates are provisional (1 hour), older ones last 30 days', () => {
    const w = 'https://alpine-earth-pat-proxy.alpine-earth.workers.dev/s2';
    expect(rule(`${w}/2026-12-05/13/4364/2897.png?v=2`)?.maxAgeMs).toBe(S2_RECENT_MAX_AGE_MS);
    expect(rule(`${w}/2026-11-20/13/4364/2897.png?v=2`)?.maxAgeMs).toBe(TILE_MAX_AGE_MS);
  });

  it('byte ranges get their own key; freshness by age', () => {
    // Nella query, non nel frammento: la Cache API ignora il `#` e gli intervalli si sovrascriverebbero.
    expect(cacheKey('https://x/a.pmtiles', 'bytes=0-16383')).toBe('https://x/a.pmtiles?ae3d-range=bytes%3D0-16383');
    expect(cacheKey('https://x/a.pmtiles', 'bytes=0-1')).not.toBe(cacheKey('https://x/a.pmtiles', 'bytes=2-3'));
    expect(cacheKey('https://x/a.png', null)).toBe('https://x/a.png');
    expect(isFresh(NOW - 1000, 2000, NOW)).toBe(true);
    expect(isFresh(NOW - 3000, 2000, NOW)).toBe(false);
    expect(isFresh(NaN, 2000, NOW)).toBe(false);
  });

  it('the page and the service worker use the same tile cache name', () => {
    expect(TILE_CACHE_NAME).toBe(TILE_CACHE);
  });
});
