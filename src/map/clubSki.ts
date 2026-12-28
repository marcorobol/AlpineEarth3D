import type { LayerSpecification, SourceSpecification } from 'maplibre-gl';
import { CLUB_REPO_URL, CLUB_ZONES, type ClubZone } from '../config/clubSki';

export const CLUB_SKI_SOURCE_ID = 'club-ski';
export const CLUB_SKI_HIT_LAYERS = ['skitour-club-track'] as const;
/** Verde scuro: diverso dall'arancione di Camptocamp e dal petrolio di skitour.fr. */
export const CLUB_SKI_COLOR = '#14713d';

export interface ClubSegmentProps {
  zone: keyof typeof CLUB_ZONES;
  /** 1 se il tratto si percorre con gli sci (dal dato; 0: collegamento non sciabile). */
  ski: number;
  /** Itinerari che passano dal tratto, fra spazi (" 12 45 "): per evidenziarne uno intero. */
  r: string;
  /** JSON `[[id, nome, difficoltà SAC 1–18 o 0], …]` degli stessi itinerari. */
  routes: string;
}

export interface ClubRoute {
  id: number;
  name: string;
  diff: number;
}

const SAC = ['', 'F', 'F+', 'PD−', 'PD', 'PD+', 'AD−', 'AD', 'AD+', 'D−', 'D', 'D+', 'TD−', 'TD', 'TD+', 'ED−', 'ED', 'ED+', 'EX'];
export const sacGrade = (diff: number): string => SAC[diff] ?? '';

export function clubRoutes(routes: string): ClubRoute[] {
  try {
    return (JSON.parse(routes) as [number, string, number][]).map(([id, name, diff]) => ({ id, name, diff }));
  } catch {
    return [];
  }
}

export const clubZone = (zone: string): ClubZone => CLUB_ZONES[zone as keyof typeof CLUB_ZONES] ?? CLUB_ZONES.at;

const link = (url: string, text: string): string => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;

export const clubSkiSource = (url: string): SourceSpecification => ({
  type: 'vector',
  url: `pmtiles://${url}`,
  // La licenza chiede il titolare in vista: tutte le zone dell'archivio, con il collegamento ai dati.
  attribution: `${link(CLUB_REPO_URL, 'Itinerari sci')}: © ÖAV, DAV, AVS · Petzl Foundation/Skitourenguru (${link(CLUB_ZONES.fr.licenseUrl, 'CC BY-ND 4.0')}) · © swisstopo/SAC`,
});

export function clubSkiLayers(visible: boolean): LayerSpecification[] {
  const visibility = visible ? 'visible' : 'none';
  const base = { source: CLUB_SKI_SOURCE_ID, 'source-layer': 'track', minzoom: 10 } as const;
  const layout = { visibility, 'line-cap': 'round', 'line-join': 'round' } as const;
  return [
    { ...base, id: 'skitour-club-casing', type: 'line', layout, paint: { 'line-color': '#ffffff', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5.5] } },
    { ...base, id: 'skitour-club-track', type: 'line', layout, paint: { 'line-color': CLUB_SKI_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 3], 'line-opacity': ['case', ['==', ['get', 'ski'], 0], 0.45, 1] } },
  ];
}
