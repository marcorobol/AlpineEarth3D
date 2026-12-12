import { describe, expect, it } from 'vitest';
import { centerLine, centerShort } from '../src/ui/centerInfo';
import { imageryById } from '../src/config/sources';

describe('center info', () => {
  const bz = imageryById('bz-2023');
  const terrain = { label: 'DTM Alto Adige 2,5 m', detail: 'passo 2,5 m, dal servizio WCS provinciale' };

  it('short line has the layer names', () => {
    expect(centerShort({ image: bz, terrain })).toBe(`${bz.label} · DTM Alto Adige 2,5 m`);
    expect(centerShort({ image: null, terrain: null })).toBe('Nessuna foto · terreno in caricamento');
  });

  it('full line for the credits list has names and details', () => {
    expect(centerLine({ image: bz, terrain })).toBe(
      `Al centro della vista. Foto: ${bz.label} (20 cm, ${bz.date}). Terreno: DTM Alto Adige 2,5 m (passo 2,5 m, dal servizio WCS provinciale).`,
    );
  });
});
