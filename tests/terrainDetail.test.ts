import { describe, expect, it } from 'vitest';
import { hdTerrainDetail } from '../src/dem/terrainDetail';
import { TN_REGION_LABEL } from '../src/dem/setup';
import { HD_DEM } from '../src/config/sources';

describe('hdTerrainDetail', () => {
  it('Trentino region archives come from R2 via the worker, not the provincial WCS', () => {
    const d = hdTerrainDetail({ id: 'tn-dsm-c16-09', label: TN_REGION_LABEL.dsm, resolutionM: 1.66 });
    expect(d).toBe('passo 1,7 m, LiDAR PAT 2014, copia in archivio, con edifici e alberi');
  });
  it('zone archives and the local folder', () => {
    expect(hdTerrainDetail({ id: 'tn-dtm-z1', label: HD_DEM.tn05.label, resolutionM: 0.5 })).toBe('passo 0,5 m, LiDAR PAT 2014, copia in archivio');
    expect(hdTerrainDetail({ id: HD_DEM.tnDsm05.id, label: HD_DEM.tnDsm05.label, resolutionM: 0.5 })).toBe('passo 0,5 m, LiDAR PAT 2014, cartella locale, con edifici e alberi');
  });
  it('WCS services keep their origin', () => {
    expect(hdTerrainDetail({ id: HD_DEM.bzDsm05.id, label: HD_DEM.bzDsm05.label, resolutionM: 0.5 })).toMatch(/servizio WCS provinciale, con edifici/);
    expect(hdTerrainDetail({ id: HD_DEM.no05.id, label: HD_DEM.no05.label, resolutionM: 0.5 })).toMatch(/Kartverket$/);
  });
});
