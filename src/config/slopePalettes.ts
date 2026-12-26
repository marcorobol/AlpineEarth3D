/** Colorazioni delle pendenze (dem/slopeTiles.ts): classi di inclinazione in gradi, ciascuna con il suo colore. */
export interface SlopeClass {
  /** Limite superiore in gradi (classe inferiore inclusa, superiore esclusa); assente nell'ultima classe. */
  until?: number;
  color: string;
  /** Opacità sullo strato sottostante (1 = copre le foto). */
  alpha?: number;
}

export interface SlopePalette {
  id: string;
  label: string;
  summary: string;
  classes: SlopeClass[];
}

export const SLOPE_PALETTES: SlopePalette[] = [
  {
    id: 'classica',
    label: 'Pendenza',
    summary: 'Da verde (piano) a viola (parete); classi di 5° sopra i 25°',
    classes: [
      { until: 15, color: '#64b25a' },
      { until: 25, color: '#c5d63a' },
      { until: 30, color: '#f6e23a' },
      { until: 35, color: '#f7a828' },
      { until: 40, color: '#ee6a1f' },
      { until: 45, color: '#d8262b' },
      { until: 55, color: '#a12a93' },
      { color: '#5a2a8c' },
    ],
  },
  {
    // Roccia sulla cartina: solo i pendii molto ripidi, in grigio (non compare nella legenda delle pendenze).
    id: 'rocce',
    label: 'Roccia',
    summary: 'Pendii oltre 34° in grigio, per la cartina',
    classes: [
      // Praticamente trasparente (0,001 × 255 = 0): sotto i 34° non è roccia.
      { until: 34, color: '#c4c3bf', alpha: 0.001 },
      { until: 39, color: '#c9c8c4', alpha: 0.6 },
      { until: 48, color: '#b9b8b4', alpha: 0.95 },
      { color: '#a2a19d', alpha: 1 },
    ],
  },
  {
    id: 'soglie',
    label: '>30°',
    summary: 'Le foto restano visibili sotto i 30°; arancio 30–40°, viola da 40°',
    classes: [
      { until: 30, color: '#cfe6c4', alpha: 0.3 },
      { until: 40, color: '#f28c1e', alpha: 0.85 },
      { color: '#7b2fbf', alpha: 0.9 },
    ],
  },
];

export const DEFAULT_SLOPE_PALETTE = 'soglie';

export const slopeById = (id: string): SlopePalette => SLOPE_PALETTES.find((p) => p.id === id) ?? SLOPE_PALETTES.find((p) => p.id === DEFAULT_SLOPE_PALETTE)!;
