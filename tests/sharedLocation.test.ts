import { describe, expect, it, vi } from 'vitest';
import {
  cleanLabel,
  extractUrls,
  findShortLink,
  interpretShared,
  isShortLink,
  parseDecimalText,
  parseDms,
  parseGeoUri,
  parseLocationUrl,
  parseSharedText,
  placeQuery,
  sharedParams,
  validCoords,
  withoutSharedParams,
} from '../src/lib/sharedLocation';
import { arrivalZoom, coordsText, openShared } from '../src/map/sharedPin';
import { handleShortLink, MAX_HOPS } from '../worker/shortLink';

/** Confronto con tolleranza (le coordinate DMS non sono esatte in binario). */
function near(got: { lat: number; lng: number } | null, lat: number, lng: number, eps = 1e-6) {
  expect(got).not.toBeNull();
  expect(got!.lat).toBeCloseTo(lat, -Math.log10(eps));
  expect(got!.lng).toBeCloseTo(lng, -Math.log10(eps));
}

describe('validCoords', () => {
  it('accepts valid ranges and rejects out-of-range, NaN and 0,0', () => {
    expect(validCoords(46.5, 11.8)).toBe(true);
    expect(validCoords(-90, 180)).toBe(true);
    expect(validCoords(90.0001, 11)).toBe(false);
    expect(validCoords(46, -180.5)).toBe(false);
    expect(validCoords(NaN, 11)).toBe(false);
    expect(validCoords(Infinity, 11)).toBe(false);
    expect(validCoords(0, 0)).toBe(false);
    expect(validCoords(0, 11)).toBe(true);
  });
});

describe('parseGeoUri', () => {
  it('reads plain geo URIs (RFC 5870)', () => {
    expect(parseGeoUri('geo:46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseGeoUri('geo:46.50921,11.82512,2950')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseGeoUri('geo:46.5,11.8;u=35')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseGeoUri('geo:46.5,11.8;crs=wgs84;u=10')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseGeoUri('GEO:-33.8568,151.2153')).toEqual({ lat: -33.8568, lng: 151.2153 });
  });
  it('reads the Android variant with q and label', () => {
    expect(parseGeoUri('geo:0,0?q=46.5,11.8(Rifugio Boè)')).toEqual({ lat: 46.5, lng: 11.8, label: 'Rifugio Boè' });
    expect(parseGeoUri('geo:0,0?q=46.5%2C11.8%28Piz%20Bo%C3%A8%29')).toEqual({ lat: 46.5, lng: 11.8, label: 'Piz Boè' });
    expect(parseGeoUri('geo:0,0?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseGeoUri('geo:46.5,11.8?z=14')).toEqual({ lat: 46.5, lng: 11.8, zoom: 14 });
    expect(parseGeoUri('geo:46.5,11.8?q=Rifugio+Boè&z=16')).toEqual({ lat: 46.5, lng: 11.8, label: 'Rifugio Boè', zoom: 16 });
  });
  it('returns null without usable coordinates', () => {
    expect(parseGeoUri('geo:0,0')).toBeNull();
    expect(parseGeoUri('geo:0,0?q=Rifugio Boè, Canazei')).toBeNull();
    expect(parseGeoUri('geo:abc')).toBeNull();
    expect(parseGeoUri('geo:91,11')).toBeNull();
    expect(parseGeoUri('geo:46,181')).toBeNull();
    expect(parseGeoUri('https://example.com')).toBeNull();
  });
});

describe('parseLocationUrl — Google Maps', () => {
  it('reads q / query / ll and similar parameters', () => {
    // Formato di WhatsApp per i messaggi di posizione.
    expect(parseLocationUrl('https://maps.google.com/maps?q=46.50921%2C11.82512&z=17&hl=it')).toEqual({ lat: 46.50921, lng: 11.82512, zoom: 17 });
    expect(parseLocationUrl('https://maps.google.com/?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('http://maps.google.it/maps?q=loc:46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps/search/?api=1&query=46.5%2C11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps?ll=46.5,11.8&z=13')).toEqual({ lat: 46.5, lng: 11.8, zoom: 13 });
    expect(parseLocationUrl('https://www.google.com/maps/dir/?api=1&destination=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://maps.google.com/maps?daddr=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.it/maps?q=46.5,+11.8')).toEqual({ lat: 46.5, lng: 11.8 });
  });
  it('prefers the place point (!3d!4d) over the camera (@)', () => {
    const u =
      'https://www.google.com/maps/place/Rifugio+Boè/@46.5100000,11.8200000,15z/data=!4m6!3m5!1s0x4778:0x1!8m2!3d46.5092135!4d11.8251278!16s%2Fg%2F1';
    expect(parseLocationUrl(u)).toEqual({ lat: 46.5092135, lng: 11.8251278, label: 'Rifugio Boè', zoom: 15 });
  });
  it('reads @lat,lng,zoom and path coordinates', () => {
    expect(parseLocationUrl('https://www.google.com/maps/@46.5,11.8,14z')).toEqual({ lat: 46.5, lng: 11.8, zoom: 14 });
    expect(parseLocationUrl('https://www.google.com/maps/@46.5,11.8,3a,75y,90t/data=!3m6')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps/@46.5,11.8,1200m/data=!3m1!1e3')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps/place/46%C2%B030%2733.2%22N+11%C2%B049%2730.5%22E/@46.509,11.825,17z')).toEqual({ lat: 46.509, lng: 11.825, zoom: 17 });
    expect(parseLocationUrl('https://www.google.com/maps/place/46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps/search/46.5,+11.8?entry=tts')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.google.com/maps/dir/Canazei/46.5,11.8/')).toEqual({ lat: 46.5, lng: 11.8 });
  });
  it('returns null for address-only links and non-map Google pages', () => {
    expect(parseLocationUrl('https://maps.google.com/maps?q=Rifugio+Boè,+Canazei&ftid=0x4778:0x1')).toBeNull();
    expect(parseLocationUrl('https://www.google.com/search?q=46.5,11.8')).toBeNull();
    expect(parseLocationUrl('https://maps.google.com/?q=95,11.8')).toBeNull();
  });
});

describe('parseLocationUrl — altri servizi', () => {
  it('Apple Maps', () => {
    expect(parseLocationUrl('https://maps.apple.com/?ll=46.5,11.8&q=Rifugio%20Bo%C3%A8')).toEqual({ lat: 46.5, lng: 11.8, label: 'Rifugio Boè' });
    expect(parseLocationUrl('https://maps.apple.com/?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://maps.apple.com/place?coordinate=46.5,11.8&name=Piz%20Bo%C3%A8')).toEqual({ lat: 46.5, lng: 11.8, label: 'Piz Boè' });
    expect(parseLocationUrl('https://maps.apple.com/?address=Canazei&ll=46.47,11.77&z=12')).toEqual({ lat: 46.47, lng: 11.77, zoom: 12 });
    expect(parseLocationUrl('https://maps.apple.com/?q=Canazei')).toBeNull();
  });
  it('OpenStreetMap', () => {
    expect(parseLocationUrl('https://www.openstreetmap.org/#map=15/46.50921/11.82512')).toEqual({ lat: 46.50921, lng: 11.82512, zoom: 15 });
    expect(parseLocationUrl('https://www.openstreetmap.org/?mlat=46.5&mlon=11.8#map=16/46.5/11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://www.openstreetmap.org/?mlat=46.5&mlon=11.8&zoom=14')).toEqual({ lat: 46.5, lng: 11.8, zoom: 14 });
    expect(parseLocationUrl('https://www.openstreetmap.org/#map=15/46.5/11.8&layers=C')).toEqual({ lat: 46.5, lng: 11.8, zoom: 15 });
    expect(parseLocationUrl('https://www.openstreetmap.org/node/123')).toBeNull();
  });
  it('Komoot, Bing, HERE, Waze, Mapy, link generici e questa app', () => {
    expect(parseLocationUrl('https://www.komoot.com/it-it/plan/@46.5092,11.8251,14z')).toEqual({ lat: 46.5092, lng: 11.8251, zoom: 14 });
    expect(parseLocationUrl('https://www.bing.com/maps?cp=46.5~11.8&lvl=15')).toEqual({ lat: 46.5, lng: 11.8, zoom: 15 });
    expect(parseLocationUrl('https://wego.here.com/?map=46.5,11.8,15,normal')).toEqual({ lat: 46.5, lng: 11.8, zoom: 15 });
    expect(parseLocationUrl('https://www.waze.com/ul?ll=46.5%2C11.8&navigate=yes')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://mapy.cz/turisticka?x=11.8&y=46.5&z=15')).toEqual({ lat: 46.5, lng: 11.8, zoom: 15 });
    expect(parseLocationUrl('https://example.org/point?lat=46.5&lon=11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseLocationUrl('https://marcorobol.github.io/AlpineEarth3D/#14.5/46.5/11.8/30/60')).toEqual({ lat: 46.5, lng: 11.8, zoom: 14.5 });
    expect(parseLocationUrl('https://www.komoot.com/it-it/highlight/123456')).toBeNull();
    expect(parseLocationUrl('https://example.org/')).toBeNull();
  });
  it('rejects other schemes and garbage', () => {
    expect(parseLocationUrl('javascript:alert(1)')).toBeNull();
    expect(parseLocationUrl('ftp://example.org/?ll=46.5,11.8')).toBeNull();
    expect(parseLocationUrl('non un link')).toBeNull();
    expect(parseLocationUrl('')).toBeNull();
  });
});

describe('coordinate scritte', () => {
  it('decimal pairs, with or without hemispheres', () => {
    expect(parseDecimalText('46.50921, 11.82512')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseDecimalText('Ci vediamo qui: 46.50921 11.82512 alle 9')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseDecimalText('46.50921°N, 11.82512°E')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseDecimalText('N 46.50921 E 11.82512')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseDecimalText('33.85680 S, 151.21530 E')).toEqual({ lat: -33.8568, lng: 151.2153 });
    expect(parseDecimalText('40.71280, -74.00600')).toEqual({ lat: 40.7128, lng: -74.006 });
    expect(parseDecimalText('46.50921;11.82512')).toEqual({ lat: 46.50921, lng: 11.82512 });
  });
  it('ignores numbers that are not coordinates', () => {
    expect(parseDecimalText('pass 46.534 11.812')).toEqual({ lat: 46.534, lng: 11.812 }); // "s" minuscola non è un emisfero
    expect(parseDecimalText('Partenza alle 9.30, rientro 17.45')).toBeNull(); // orari: meno di tre decimali
    expect(parseDecimalText('46.5, 11.8')).toBeNull(); // pochi decimali: troppo ambiguo nel testo libero
    expect(parseDecimalText('costo 12 euro, 3 persone')).toBeNull();
    expect(parseDecimalText('95.12345, 11.12345')).toBeNull();
    expect(parseDecimalText('46.12345, 191.12345')).toBeNull();
    expect(parseDecimalText('IP 192.168.1.10')).toBeNull();
  });
  it('degrees, minutes, seconds (Google Maps style)', () => {
    near(parseDms(`46°30'33.2"N 11°49'30.5"E`), 46 + 30 / 60 + 33.2 / 3600, 11 + 49 / 60 + 30.5 / 3600);
    near(parseDms('46° 30′ 33″ N, 11° 49′ 30″ E'), 46 + 30 / 60 + 33 / 3600, 11 + 49 / 60 + 30 / 3600);
    near(parseDms(`11°49'30.5"E 46°30'33.2"N`), 46 + 30 / 60 + 33.2 / 3600, 11 + 49 / 60 + 30.5 / 3600);
    near(parseDms(`33°51'24.5"S 151°12'55.1"E`), -(33 + 51 / 60 + 24.5 / 3600), 151 + 12 / 60 + 55.1 / 3600);
    near(parseDms(`40°42'46"N 74°0'21"O`), 40 + 42 / 60 + 46 / 3600, -(74 + 21 / 3600));
    near(parseDms('46°30.5′N 11°49.5′E'), 46 + 30.5 / 60, 11 + 49.5 / 60);
    expect(parseDms(`46°30'N 11°49'N`)).toBeNull();
    expect(parseDms(`95°30'N 11°49'E`)).toBeNull();
  });
});

describe('parseSharedText — testi reali condivisi', () => {
  it('WhatsApp location message forwarded as text', () => {
    expect(parseSharedText('https://maps.google.com/maps?q=46.50921%2C11.82512&z=17&hl=it')).toEqual({ lat: 46.50921, lng: 11.82512, zoom: 17 });
    expect(parseSharedText('Posizione: https://maps.google.com/?q=46.50921,11.82512')).toEqual({ lat: 46.50921, lng: 11.82512 });
  });
  it('Google Maps share text with name, address and long link', () => {
    const t = 'Rifugio Boè\nPasso Pordoi, 38032 Canazei TN\nhttps://www.google.com/maps/place/Rifugio+Bo%C3%A8/@46.51,11.82,15z/data=!3d46.5092!4d11.8251';
    expect(parseSharedText(t)).toEqual({ lat: 46.5092, lng: 11.8251, label: 'Rifugio Boè', zoom: 15 });
  });
  it('label from first text line, then from title', () => {
    expect(parseSharedText('Parcheggio al passo\nhttps://maps.google.com/?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8, label: 'Parcheggio al passo' });
    expect(parseSharedText('https://maps.google.com/?q=46.5,11.8', 'Ritrovo')).toEqual({ lat: 46.5, lng: 11.8, label: 'Ritrovo' });
    expect(parseSharedText('Segnaposto inserito\nhttps://maps.google.com/?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8 });
    expect(parseSharedText('Dropped pin\nnear Canazei\nhttps://maps.google.com/?q=46.5,11.8')).toEqual({ lat: 46.5, lng: 11.8, label: 'near Canazei' });
  });
  it('plain coordinates and DMS in text', () => {
    expect(parseSharedText('46.50921, 11.82512')).toEqual({ lat: 46.50921, lng: 11.82512 });
    expect(parseSharedText('46.5, 11.8')).toBeNull();
    near(parseSharedText(`Punto d'incontro 46°30'33.2"N 11°49'30.5"E`), 46.509222, 11.825139, 1e-5);
    expect(parseSharedText(`Punto d'incontro 46°30'33.2"N 11°49'30.5"E`)?.label).toBe("Punto d'incontro");
    expect(parseSharedText('Parcheggio: 46.50921, 11.82512')).toEqual({ lat: 46.50921, lng: 11.82512, label: 'Parcheggio' });
  });
  it('skips links without coordinates and uses the next one', () => {
    expect(parseSharedText('Guarda https://example.org/foto e poi https://maps.google.com/?q=46.5,11.8.')).toEqual({ lat: 46.5, lng: 11.8, label: 'Guarda e poi' });
  });
  it('returns null on text without positions', () => {
    expect(parseSharedText('Ciao, ci vediamo domani')).toBeNull();
    expect(parseSharedText('https://maps.app.goo.gl/AbCdEf123')).toBeNull();
    expect(parseSharedText('')).toBeNull();
  });
});

describe('link e parametri', () => {
  it('extractUrls trims trailing punctuation', () => {
    expect(extractUrls('(vedi https://maps.google.com/?q=46.5,11.8).')).toEqual(['https://maps.google.com/?q=46.5,11.8']);
    expect(extractUrls('geo:46.5,11.8, poi https://x.y/z!')).toEqual(['geo:46.5,11.8', 'https://x.y/z']);
  });
  it('short links', () => {
    expect(isShortLink('https://maps.app.goo.gl/AbCdEf123')).toBe(true);
    expect(isShortLink('https://goo.gl/maps/AbCdEf123')).toBe(true);
    expect(isShortLink('https://g.co/kgs/AbCd')).toBe(true);
    expect(isShortLink('https://goo.gl/AbCd')).toBe(false);
    expect(isShortLink('https://maps.app.goo.gl/')).toBe(false);
    expect(isShortLink('https://maps.app.goo.gl.evil.example/x')).toBe(false);
    expect(isShortLink('https://bit.ly/x')).toBe(false);
    expect(isShortLink('ftp://maps.app.goo.gl/x')).toBe(false);
    expect(findShortLink('Rifugio Boè\nhttps://maps.app.goo.gl/AbCdEf123?g_st=iw')).toBe('https://maps.app.goo.gl/AbCdEf123?g_st=iw');
    expect(findShortLink('niente qui')).toBeNull();
  });
  it('placeQuery for address-only links', () => {
    expect(placeQuery('https://maps.google.com/maps?q=Rifugio+Bo%C3%A8,+Canazei&ftid=0x1')).toBe('Rifugio Boè, Canazei');
    expect(placeQuery('https://www.google.com/maps/place/Rifugio+Bo%C3%A8/data=!4m2')).toBe('Rifugio Boè');
    expect(placeQuery('https://maps.google.com/?q=46.5,11.8')).toBeNull();
    expect(placeQuery('https://example.org/?q=Canazei')).toBeNull();
    expect(placeQuery('non un link')).toBeNull();
  });
  it('sharedParams / withoutSharedParams', () => {
    expect(sharedParams(new URLSearchParams(''))).toBeNull();
    expect(sharedParams(new URLSearchParams('?s2=1'))).toBeNull();
    expect(sharedParams(new URLSearchParams('?title=&text=ciao&url='))).toEqual({ text: 'ciao' });
    expect(sharedParams(new URLSearchParams('?geo=geo%3A46.5%2C11.8'))).toEqual({ geo: 'geo:46.5,11.8' });
    expect(withoutSharedParams('?text=a&title=b&url=c&geo=d')).toBe('');
    expect(withoutSharedParams('?debug=1&text=a')).toBe('?debug=1');
  });
  it('cleanLabel', () => {
    expect(cleanLabel('  Rifugio   Boè ')).toBe('Rifugio Boè');
    expect(cleanLabel('46.5, 11.8')).toBeUndefined();
    expect(cleanLabel('')).toBeUndefined();
    expect(cleanLabel('x'.repeat(100))).toHaveLength(80);
  });
});

describe('interpretShared', () => {
  it('handles Android share (link in text, url empty), geo handler and short links', () => {
    expect(interpretShared({ text: 'https://maps.google.com/?q=46.5,11.8' })).toEqual({ kind: 'location', location: { lat: 46.5, lng: 11.8 } });
    expect(interpretShared({ geo: 'geo:0,0?q=46.5,11.8(Boè)' })).toEqual({ kind: 'location', location: { lat: 46.5, lng: 11.8, label: 'Boè' } });
    expect(interpretShared({ title: 'Rifugio Boè', text: 'https://maps.app.goo.gl/AbC' })).toEqual({ kind: 'short-link', url: 'https://maps.app.goo.gl/AbC', label: 'Rifugio Boè' });
    expect(interpretShared({ text: 'Rifugio Boè\nhttps://maps.app.goo.gl/AbC' })).toEqual({ kind: 'short-link', url: 'https://maps.app.goo.gl/AbC', label: 'Rifugio Boè' });
    expect(interpretShared({ text: 'ciao' })).toEqual({ kind: 'none' });
  });
});

describe('openShared', () => {
  const mk = () => ({ onLocation: vi.fn(), notify: vi.fn() });
  it('resolves a short link via the Worker', async () => {
    const env = mk();
    const fetchFn = vi.fn(async (u: RequestInfo | URL) => {
      expect(String(u)).toBe('https://w.dev/link?u=https%3A%2F%2Fmaps.app.goo.gl%2FAbC');
      return Response.json({ url: 'https://maps.google.com/maps?q=46.5,11.8&ftid=1' });
    }) as unknown as typeof fetch;
    await openShared({ text: 'Rifugio Boè\nhttps://maps.app.goo.gl/AbC' }, { ...env, workerUrl: 'https://w.dev', fetchFn });
    expect(env.onLocation).toHaveBeenCalledWith({ lat: 46.5, lng: 11.8, label: 'Rifugio Boè' });
    expect(env.notify).not.toHaveBeenCalled();
  });
  it('falls back to a name search when the link has only an address', async () => {
    const env = mk();
    const fetchFn = (async () => Response.json({ url: 'https://maps.google.com/maps?q=Rifugio+Bo%C3%A8,+Canazei&ftid=1' })) as unknown as typeof fetch;
    const geocode = vi.fn(async () => ({ lat: 46.51, lng: 11.82, label: 'Rifugio Boè' }));
    await openShared({ text: 'https://maps.app.goo.gl/AbC' }, { ...env, workerUrl: 'https://w.dev', fetchFn, geocode });
    expect(geocode).toHaveBeenCalledWith('Rifugio Boè, Canazei');
    expect(env.onLocation).toHaveBeenCalledWith({ lat: 46.51, lng: 11.82, label: 'Rifugio Boè' });
    expect(env.notify.mock.calls[0][0]).toContain('cercata per nome');
  });
  it('notifies when the short link cannot be resolved or nothing is found', async () => {
    const env = mk();
    await openShared({ text: 'https://maps.app.goo.gl/AbC' }, { ...env }); // nessun Worker configurato
    const failing = (async () => new Response('x', { status: 502 })) as unknown as typeof fetch;
    await openShared({ text: 'https://maps.app.goo.gl/AbC' }, { ...env, workerUrl: 'https://w.dev', fetchFn: failing });
    const throwing = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    await openShared({ text: 'https://maps.app.goo.gl/AbC' }, { ...env, workerUrl: 'https://w.dev', fetchFn: throwing });
    await openShared({ text: 'ciao' }, env);
    expect(env.onLocation).not.toHaveBeenCalled();
    expect(env.notify).toHaveBeenCalledTimes(4);
    expect(env.notify.mock.calls[0][0]).toContain('link breve');
    expect(env.notify.mock.calls[3][0]).toContain('nessuna posizione');
  });
  it('arrival zoom and coordinates text', () => {
    expect(arrivalZoom(undefined)).toBe(15);
    expect(arrivalZoom(3)).toBe(12);
    expect(arrivalZoom(21)).toBe(16);
    expect(arrivalZoom(14)).toBe(14);
    expect(coordsText(46.5092135, 11.8251278)).toBe('46.50921, 11.82513');
  });
});

describe('Worker /link', () => {
  const ENV = { ALLOWED_ORIGINS: 'https://marcorobol.github.io' };
  const ORIGIN = { Origin: 'https://marcorobol.github.io' };
  const req = (u: string, headers: Record<string, string> = ORIGIN) => new Request(`https://w.dev/link?u=${encodeURIComponent(u)}`, { headers });
  const redirect = (to: string, status = 302) => new Response('corpo ignorato', { status, headers: { Location: to } });

  it('follows short-link redirects and returns the final URL without fetching it', async () => {
    const calls: string[] = [];
    const fetchFn = (async (u: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(u));
      expect(init?.redirect).toBe('manual');
      if (String(u) === 'https://goo.gl/maps/AbC') return redirect('https://maps.app.goo.gl/XyZ', 301);
      return redirect('https://www.google.com/maps/place/Rifugio/@46.5,11.8,15z');
    }) as unknown as typeof fetch;
    const res = await handleShortLink(req('http://goo.gl/maps/AbC'), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://www.google.com/maps/place/Rifugio/@46.5,11.8,15z' });
    expect(calls).toEqual(['https://goo.gl/maps/AbC', 'https://maps.app.goo.gl/XyZ']);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://marcorobol.github.io');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rejects other origins, hosts and methods without fetching', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC', { Origin: 'https://evil.example' }), ENV, fetchFn)).status).toBe(403);
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC', {}), ENV, fetchFn)).status).toBe(403);
    expect((await handleShortLink(req('https://example.org/x'), ENV, fetchFn)).status).toBe(400);
    expect((await handleShortLink(req('https://bit.ly/x'), ENV, fetchFn)).status).toBe(400);
    expect((await handleShortLink(req('https://maps.app.goo.gl.evil.example/x'), ENV, fetchFn)).status).toBe(400);
    expect((await handleShortLink(new Request('https://w.dev/link', { headers: ORIGIN }), ENV, fetchFn)).status).toBe(400);
    expect((await handleShortLink(new Request('https://w.dev/link?u=x', { method: 'POST', headers: ORIGIN }), ENV, fetchFn)).status).toBe(405);
    expect((await handleShortLink(new Request('https://w.dev/link', { method: 'OPTIONS', headers: ORIGIN }), ENV, fetchFn)).status).toBe(204);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('handles missing redirects, loops, bad schemes and network errors', async () => {
    const ok = (async () => new Response('pagina', { status: 200 })) as unknown as typeof fetch;
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC'), ENV, ok)).status).toBe(404);
    let n = 0;
    const loop = (async () => (n++, redirect('https://maps.app.goo.gl/AbC'))) as unknown as typeof fetch;
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC'), ENV, loop)).status).toBe(508);
    expect(n).toBe(MAX_HOPS);
    const js = (async () => redirect('javascript:alert(1)')) as unknown as typeof fetch;
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC'), ENV, js)).status).toBe(502);
    const down = (async () => {
      throw new TypeError('rete');
    }) as unknown as typeof fetch;
    expect((await handleShortLink(req('https://maps.app.goo.gl/AbC'), ENV, down)).status).toBe(502);
  });

  it('resolves relative Location headers', async () => {
    const fetchFn = (async (u: RequestInfo | URL) =>
      String(u).endsWith('/AbC') ? redirect('/XyZ') : redirect('https://maps.google.com/?q=46.5,11.8')) as unknown as typeof fetch;
    const res = await handleShortLink(req('https://maps.app.goo.gl/AbC'), ENV, fetchFn);
    expect(await res.json()).toEqual({ url: 'https://maps.google.com/?q=46.5,11.8' });
  });
});
