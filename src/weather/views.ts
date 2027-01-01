/**
 * Viste fatte di una sola variabile del modello, stesa a fasce di colore: variabile nei file, soglie, colori e riga
 * della legenda. Soglie e colori sono scelte nostre.
 */
import type { Model } from './maps';

export type Rgb = [number, number, number];

export interface View {
  variable: string;
  /** Soglie nell'unità della legenda, crescenti; `colors[i]` vale da `breaks[i]`. */
  breaks: number[];
  colors: Rgb[];
  /** Da unità della legenda a unità dei file (es. km/h → m/s). */
  toFile: number;
  /** Sotto la prima soglia: trasparente (true) o il primo colore. */
  clearBelow: boolean;
  note: string;
  /** Il modello ha la variabile. */
  in(model: Model): boolean;
}

/** Colori delle scie del vento: senza fondo, devono leggersi sulla base chiara. */
const WIND: Rgb[] = [[104, 128, 150], [30, 140, 88], [184, 140, 0], [226, 104, 8], [212, 40, 32], [166, 16, 108], [98, 8, 138]];
const HEIGHT: Rgb[] = [[120, 60, 170], [70, 100, 210], [86, 170, 230], [170, 226, 236], [196, 232, 160], [244, 232, 120], [248, 170, 70], [216, 80, 52]];
const HEIGHT_M = [0, 500, 1000, 1500, 2000, 2500, 3000, 3500];

export const VIEWS = {
  wind: { variable: 'wind_speed_10m', breaks: [0, 10, 20, 30, 50, 70, 100], colors: WIND, toFile: 1 / 3.6, clearBelow: false, note: 'Vento medio a 10 m in km/h: le scie vanno dove va il vento, molto accelerate. Il modello ha una maglia di 1–2 km: non distingue valli strette e creste.', in: () => true },
  gusts: { variable: 'wind_gusts_10m', breaks: [0, 20, 40, 60, 80, 100, 130], colors: WIND, toFile: 1 / 3.6, clearBelow: false, note: 'Raffiche massime a 10 m in km/h: il colore è la raffica, il movimento segue la direzione del vento medio. In cresta e nelle gole possono essere molto più forti.', in: () => true },
  temperature: {
    variable: 'temperature_2m',
    breaks: [-30, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30],
    colors: [[120, 60, 170], [72, 72, 200], [60, 120, 220], [100, 180, 236], [190, 232, 244], [200, 232, 160], [240, 236, 120], [252, 196, 72], [244, 136, 52], [224, 72, 48], [160, 24, 48]] as Rgb[],
    toFile: 1,
    clearBelow: false,
    note: 'Temperatura a 2 m in °C, alla quota del terreno del modello, più liscia di quello vero.',
    in: () => true,
  },
  freezing: { variable: 'freezing_level_height', breaks: HEIGHT_M, colors: HEIGHT, toFile: 1, clearBelow: false, note: 'Zero termico: quota (m) a cui l’aria è a 0 °C.', in: (m: Model) => Boolean(m.heights && !m.noFreezing) },
  snowline: { variable: 'snowfall_height', breaks: HEIGHT_M, colors: HEIGHT, toFile: 1, clearBelow: false, note: 'Quota neve (m): sopra, le precipitazioni arrivano al suolo come neve. Vale dove piove o nevica.', in: (m: Model) => Boolean(m.heights) },
  lowcloud: {
    variable: 'cloud_cover_low',
    breaks: [10, 30, 50, 70, 90],
    colors: [[222, 214, 190], [198, 188, 160], [170, 158, 130], [138, 126, 100], [104, 94, 74]] as Rgb[],
    toFile: 1,
    clearBelow: true,
    note: 'Nuvole basse (fino a circa 2 km di quota), in % di cielo coperto: dove toccano il terreno sono nebbia.',
    in: (m: Model) => Boolean(m.convection),
  },
  storms: {
    variable: 'cape',
    breaks: [100, 300, 500, 1000, 1500, 2500],
    colors: [[255, 236, 130], [255, 190, 60], [244, 120, 40], [224, 48, 48], [200, 30, 150], [120, 20, 160]] as Rgb[],
    toFile: 1,
    clearBelow: true,
    note: 'CAPE (J/kg): l’energia disponibile ai temporali. Alta non vuol dire che scoppieranno.',
    in: (m: Model) => Boolean(m.convection),
  },
} satisfies Record<string, View>;

export type ViewMode = keyof typeof VIEWS;
export const isView = (mode: string): mode is ViewMode => mode in VIEWS;
