import { describe, expect, it } from 'vitest';
import { appLinks, waypointGpx } from '../src/map/openIn';

describe('apri un punto in altre app', () => {
  it('collegamenti, con «geo:» solo su Android', () => {
    expect(appLinks(46.5, 11.25, false).map((l) => l.url)).toEqual(['https://www.google.com/maps/search/?api=1&query=46.50000,11.25000', 'https://maps.apple.com/?ll=46.50000,11.25000&q=46.50000,11.25000']);
    expect(appLinks(46.5, 11.25, true).at(-1)?.url).toBe('geo:46.50000,11.25000?q=46.50000,11.25000');
  });

  it('GPX con quota e nome protetto', () => {
    const g = waypointGpx(46.5, 11.25, 'Cima <1> & Co', 2000.4);
    expect(g).toContain('<wpt lat="46.50000" lon="11.25000"><ele>2000</ele><name>Cima &#60;1&#62; &#38; Co</name></wpt>');
    expect(waypointGpx(1, 2, 'x', null)).not.toContain('<ele>');
  });
});
