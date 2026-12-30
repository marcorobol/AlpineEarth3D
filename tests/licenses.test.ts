import { describe, expect, it } from 'vitest';
import { licenseText } from '../scripts/vite/licenses';

describe('licenses.txt', () => {
  const text = licenseText(process.cwd(), 'https://example.org/repo');
  it('carries the GPL, the source address and the library notices', () => {
    expect(text).toContain('GNU GENERAL PUBLIC LICENSE');
    expect(text).toContain('https://example.org/repo');
    for (const name of ['maplibre-gl ', '@openmeteo/weather-map-layer ', 'geotiff ', 'proj4 ']) expect(text).toContain(name);
  });
  it('leaves out what the build does not ship', () => {
    expect(text).not.toMatch(/^web-worker /m);
  });
});
