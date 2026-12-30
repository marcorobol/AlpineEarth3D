import { describe, expect, it } from 'vitest';
import { demLayerAttribution, hdTerrainDetail } from '../src/dem/terrainDetail';
import { TN_REGION_LABEL } from '../src/dem/setup';
import { HD_DEM, MAPTERHORN } from '../src/config/sources';
import { demSource } from '../src/map/style';
import { splitCredit } from '../src/map/credits';
import { SWISS_DSM_ATTRIBUTION, swissDsmLayer } from '../src/dem/swissDsm';

describe('hdTerrainDetail', () => {
  it('Trentino region archives come from R2 via the worker, not the provincial WCS', () => {
    const d = hdTerrainDetail({ id: 'tn-dsm-c16-09', label: TN_REGION_LABEL.dsm, resolutionM: 1.66 });
    expect(d).toBe('passo 1,7 m, LiDAR PAT 2014, copia in archivio, con edifici e alberi');
  });
  it('zone archives and the local folder', () => {
    expect(hdTerrainDetail({ id: 'tn-dtm-z1', label: HD_DEM.tn05.label, resolutionM: 0.5 })).toBe('passo 0,5 m, LiDAR PAT 2014, copia in archivio');
    expect(hdTerrainDetail({ id: HD_DEM.tnDsm05.id, label: HD_DEM.tnDsm05.label, resolutionM: 0.5 })).toBe('passo 0,5 m, LiDAR PAT 2014, cartella locale, con edifici e alberi');
  });
  it('the Swiss surface model is not a provincial WCS', () => {
    expect(hdTerrainDetail(swissDsmLayer())).toBe('passo 2 m, da swisstopo, con edifici e alberi');
  });
  it('WCS services keep their origin', () => {
    expect(hdTerrainDetail({ id: HD_DEM.bzDsm05.id, label: HD_DEM.bzDsm05.label, resolutionM: 0.5 })).toMatch(/servizio WCS provinciale, con edifici/);
    expect(hdTerrainDetail({ id: HD_DEM.no05.id, label: HD_DEM.no05.label, resolutionM: 0.5 })).toMatch(/Kartverket$/);
  });
});

describe('demLayerAttribution', () => {
  it('every HD layer maps to one part of the terrain source attribution', () => {
    const spec = demSource('dsm', [SWISS_DSM_ATTRIBUTION, HD_DEM.tnDsm05.attribution, HD_DEM.tn05.attribution, HD_DEM.no05.attribution]) as { type: string; attribution?: string };
    // Come le divide la striscia delle attribuzioni (le fonti di Mapterhorn, tra parentesi, restano insieme).
    const parts = splitCredit({ id: 'dem', ...spec }, []).map((p) => p.attribution);
    for (const id of ['mapterhorn', 'bz-dsm-05', 'bz-dsm-25', 'bz-dtm-05', 'bz-dtm-25', 'no-dtm-05', 'tn-dsm-c16-06', 'tn-dsm-05', 'tn-dtm-c16-01', 'tn-dtm-05', swissDsmLayer().id]) {
      expect(parts).toContain(demLayerAttribution(id));
    }
    expect(demLayerAttribution('mapterhorn')).toBe(MAPTERHORN.attribution);
    expect(demLayerAttribution('tn-dsm-c16-06')).toBe(HD_DEM.tnDsm05.attribution);
  });
});
