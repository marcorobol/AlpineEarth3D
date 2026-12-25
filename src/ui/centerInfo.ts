import type { ImagerySource } from '../config/sources';
import { fmt } from './dom';

export interface TerrainInfo {
  label: string;
  detail: string;
}

export interface CenterInfo {
  image: ImagerySource | null;
  terrain: TerrainInfo | null;
}

/**
 * Foto e terreno al centro della vista, sempre visibili in testa alla riga delle fonti (2026-12-12): contano i nomi
 * degli strati più del passo. Prima c'era una barra a tutta larghezza, poi per poco una pillola con il solo passo.
 */
export function centerShort(s: CenterInfo): string {
  // Sulla cartina non c'è foto: non si scrive, resta il terreno.
  return `${s.image ? `${s.image.label} · ` : ''}${s.terrain ? s.terrain.label : 'terreno in caricamento'}`;
}

/** Prima voce dell'elenco completo delle fonti: i nomi con risoluzione, data e origine. */
export function centerLine(s: CenterInfo): string {
  const image = s.image
    ? `${s.image.label} (${s.image.resolutionM === undefined ? 'risoluzione variabile' : fmt.res(s.image.resolutionM)}, ${s.image.date ?? 'data non indicata'})`
    : 'nessuna immagine';
  const terrain = s.terrain ? `${s.terrain.label} (${s.terrain.detail})` : 'in caricamento';
  return `Al centro della vista. Foto: ${image}. Terreno: ${terrain}.`;
}
