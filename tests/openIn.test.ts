import { describe, expect, it } from 'vitest';
import { geoUrl, waypointGpx, webMapUrl } from '../src/map/openIn';

describe('apri un punto in altre app', () => {
  it('indirizzo geo: e collegamento web', () => {
    expect(geoUrl(46.5, 11.25)).toBe('geo:46.50000,11.25000?q=46.50000,11.25000');
    expect(webMapUrl(46.5, 11.25)).toContain('query=46.50000,11.25000');
  });

  it('GPX con quota e nome protetto', () => {
    const g = waypointGpx(46.5, 11.25, 'Cima <1> & Co', 2000.4);
    expect(g).toContain('<wpt lat="46.50000" lon="11.25000"><ele>2000</ele><name>Cima &#60;1&#62; &#38; Co</name></wpt>');
    expect(waypointGpx(1, 2, 'x', null)).not.toContain('<ele>');
  });
});
