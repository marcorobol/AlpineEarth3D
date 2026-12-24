/** Prodotti neve Copernicus (CLMS HR-S&I), condivisi tra Worker e app. */
export type SnowKind = 'snow' | 'wet';

export const SNOW_PRODUCTS: Record<SnowKind, { collection: string; label: string; detail: string }> = {
  snow: { collection: '2bb9974a-0eb8-484d-adf1-20cc307021b6', label: 'Neve', detail: 'frazione di neve, Sentinel-2, 20 m' },
  wet: { collection: '41fc21f0-b657-4346-a4ab-aafc8cc636f2', label: 'Neve bagnata', detail: 'radar Sentinel-1, 60 m' },
};
/** Cambia se cambiano colori o classi: invalida la cache delle tessere. */
export const SNOW_VERSION = 2;
/** Area servita (Alpi): [O, S, E, N]. */
export const SNOW_BOUNDS: [number, number, number, number] = [4.5, 43, 17, 48.5];
export const SNOW_ATTRIBUTION = 'Generated using European Union’s Copernicus Land Monitoring Service information';
