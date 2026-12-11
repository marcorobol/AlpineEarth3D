import { describe, expect, it } from 'vitest';
import { IMAGERY_SETS } from '../src/config/sources';
import { PREVIEW_ZOOM, previewKey, previewSources, tileAt } from '../src/map/setPreview';

const set = (id: string) => IMAGERY_SETS.find((s) => s.id === id)!;

describe('photo set previews', () => {
  it('tile containing a point (z13, Trento)', () => {
    // formula standard XYZ (slippy map): x = 4349, y = 2912
    expect(tileAt(11.12, 46.07, PREVIEW_ZOOM)).toEqual([4349, 2912]);
  });

  it('Trento: an archive set shows only its own photo (no background), Alto Adige years nothing', () => {
    expect(previewSources(set('tn-2015'), 11.12, 46.07).map((s) => s.id)).toEqual(['tn-2015']);
    expect(previewSources(set('bz-2020'), 11.12, 46.07).map((s) => s.id)).not.toContain('bz-2020');
  });

  it('sources with a minimum zoom above the preview are left out', () => {
    for (const s of IMAGERY_SETS.flatMap((x) => previewSources(x, 6.5, 45.9))) expect(s.minzoom ?? 0).toBeLessThanOrEqual(PREVIEW_ZOOM);
  });

  it('key changes with the tile, not within it', () => {
    const s = set('agea');
    expect(previewKey(s, 11.12, 46.07)).toBe(previewKey(s, 11.1201, 46.0701));
    expect(previewKey(s, 11.12, 46.07)).not.toBe(previewKey(s, 11.5, 46.07));
  });
});
