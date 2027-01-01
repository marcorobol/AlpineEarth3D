import { describe, expect, it } from 'vitest';
import { compactOwners } from '../src/ui/credits';

describe('riga ridotta delle fonti', () => {
  it('abbrevia i titolari presenti, senza aggiungerne', () => {
    const present = ['OpenStreetMap', 'EOxCloudless by EOX (2024) e Copernicus Sentinel-2', 'Camptocamp.org'];
    expect(compactOwners(present, ['OpenStreetMap', [/EOX/i, 'EOX'], [/Copernicus/, 'Copernicus'], 'Mapterhorn'])).toEqual(['OpenStreetMap', 'EOX', 'Copernicus']);
  });
});
