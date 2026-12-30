import * as maplibregl from 'maplibre-gl';
import type { OmProtocolSettings } from '@openmeteo/weather-map-layer';
import { OPEN_METEO_ATTRIBUTION } from './openMeteo';
import { arrowGrid, arrowLines, contains, fieldUrl, padded, wrapLng, type Model } from './maps';
import { MeteoMasks } from './masks';
import { DEPTH_CM, FRESH_CM, paintBox, SNOW_SCALE } from './snow';
import { snowShare, WEATHER_COLORS, WEATHER_VARIABLE, weatherClass } from './significant';

const CLOUD = 'meteo-cloud';
const RAIN = 'meteo-rain';
const SNOW = 'meteo-snow';
const WIND = 'meteo-wind';
/** Tempo significativo: il campo unico che, quando è scelto, prende il posto di nuvole, pioggia e neve. */
const SIG = 'meteo-sig';
const DEPTH = 'meteo-depth';
const FRESH = 'meteo-fresh';

/** Cosa mostra la mappa: la previsione, il tempo significativo, la neve al suolo o quella fresca. */
export type MeteoMode = 'forecast' | 'significant' | 'depth' | 'fresh';
/** Passo (pixel) tra le frecce del vento. */
const ARROW_PX = 32;

type Lib = typeof import('@openmeteo/weather-map-layer');
type Rgba = [number, number, number, number];

export const RAIN_BREAKS = [0.1, 0.5, 1, 2, 4, 8, 15];
export const RAIN_COLORS: Rgba[] = [[158, 210, 255, 0.55], [104, 175, 250, 0.65], [58, 132, 240, 0.72], [30, 92, 214, 0.78], [22, 60, 170, 0.83], [16, 36, 128, 0.88], [70, 16, 120, 0.9]];
export const SNOW_COLORS: Rgba[] = [[232, 220, 255, 0.6], [209, 188, 252, 0.7], [184, 154, 245, 0.76], [158, 118, 232, 0.82], [132, 84, 212, 0.86], [106, 54, 184, 0.9], [84, 30, 150, 0.92]];

/** Copertura nuvolosa (%): velo grigio freddo sul terreno color panna, più coprente dove il cielo è più chiuso; sereno trasparente. */
export const CLOUD_BREAKS = [10, 30, 50, 70, 90];
export const CLOUD_COLORS: Rgba[] = [[104, 122, 148, 0.16], [100, 118, 146, 0.27], [94, 112, 142, 0.38], [86, 104, 136, 0.48], [76, 94, 128, 0.58]];

/** Dalle variabili del file (tutte sulla stessa griglia) alla categoria di ogni cella. */
function weatherRule(): import('@openmeteo/weather-map-layer').VariableDerivationRule {
  /** Se il file non distingue la neve, la si stima dall'aria a 2 m. */
  const AIR = ['temperature_2m', 'relative_humidity_2m'];
  const extras = (stored: ReadonlySet<string>): string[] => [
    ...['snowfall_water_equivalent', 'weather_code'].filter((v) => stored.has(v)),
    ...(!stored.has('snowfall_water_equivalent') && AIR.every((v) => stored.has(v)) ? AIR : []),
  ];
  return {
    pattern: new RegExp(`^${WEATHER_VARIABLE}$`),
    provides: { directions: false, barbs: false },
    // La precipitazione nei file è la somma sul passo (1, 3 o 6 ore).
    usesDeltaTime: true,
    scaleFactor: 1,
    getSourceVars: ({ stored }) => ['precipitation', 'cloud_cover', ...extras(stored)],
    process: ([rain, cloud, ...rest], { stored, deltaTimeHours }) => {
      const of = new Map(extras(stored).map((name, i) => [name, rest[i]]));
      const [snow, code, t, rh] = ['snowfall_water_equivalent', 'weather_code', ...AIR].map((name) => of.get(name));
      const hours = deltaTimeHours ?? 1;
      const snowAt = (i: number): number => (snow ? snow[i] / hours : t && rh ? (rain[i] / hours) * snowShare(t[i], rh[i]) : NaN);
      return { values: rain.map((mm, i) => weatherClass({ rain: mm / hours, cloud: cloud[i], snow: snowAt(i), code: code ? code[i] : NaN })), directions: undefined };
    },
  };
}

/** Colore della freccia per velocità (km/h): stessa scala della legenda. */
export const WIND_STOPS: [number, string][] = [[0, '#5f6673'], [25, '#a87400'], [50, '#e8590c'], [75, '#d6162a'], [100, '#8a0f6b']];

/** Coperture che seguono le richieste delle tessere (una sola mappa nell'app). */
let masks: MeteoMasks | undefined;

let lib: Promise<{ lib: Lib; settings: OmProtocolSettings }> | null = null;

/** La libreria (GPL-2.0-only, vedi NOTICE.md) si carica solo quando si apre il meteo. */
function load(): Promise<{ lib: Lib; settings: OmProtocolSettings }> {
  lib ??= Promise.all([import('@openmeteo/weather-map-layer'), import('@openmeteo/file-reader')]).then(([l, reader]) => {
    const d = l.defaultOmProtocolSettings;
    // Sotto la prima soglia trasparente: senza, l'asciutto resta velato.
    const scale = (colors: Rgba[], breaks = RAIN_BREAKS, unit = 'mm/h') => ({ type: 'breakpoint' as const, unit, breakpoints: [0, ...breaks], colors: [[255, 255, 255, 0] as Rgba, ...colors] });
    // Blocchi da 128 KB invece di 32: l'indice del file si legge con meno richieste una dopo l'altra (il bucket è
    // lontano); 48 MB di blocchi, circa un giorno di ore scaricate in anticipo; 9 stati in memoria: l'ora mostrata, la
    // successiva preparata e una di margine.
    const fileReaderConfig = { ...d.fileReaderConfig, cache: new reader.LruBlockCache(128 * 1024, 384), derivationRules: [weatherRule(), ...l.defaultDerivationRules] };
    const settings: OmProtocolSettings = { ...d, fileReaderConfig, maxStatesWithData: 9, colorScales: { ...d.colorScales, precipitation: scale(RAIN_COLORS), snowfall_water_equivalent: scale(SNOW_COLORS), cloud_cover: scale(CLOUD_COLORS, CLOUD_BREAKS, '%') } };
    // Spessore nei file in metri.
    settings.colorScales.snow_depth = { type: 'breakpoint', unit: 'm', breakpoints: [0, ...DEPTH_CM.map((cm) => cm / 100)], colors: [[255, 255, 255, 0], ...SNOW_SCALE.map(([r, g, b]): Rgba => [r, g, b, 0.88])] };
    // Una categoria per colore: le soglie sono i numeri delle categorie.
    settings.colorScales[WEATHER_VARIABLE] = { type: 'breakpoint', unit: '', breakpoints: WEATHER_COLORS.map((_, i) => i), colors: WEATHER_COLORS.map(([r, g, b]): Rgba => [r, g, b, 0.86]) };
    maplibregl.addProtocol('om', async (params, abort) => {
      const done = masks?.track(params.url);
      if (done) abort.signal.addEventListener('abort', done);
      let failed = true;
      try {
        const res = await l.omProtocol(params, abort, settings);
        failed = false;
        return res;
      } finally {
        done?.();
        // Anche un errore chiude il primo caricamento: la rotella non resta per sempre.
        if (failed || params.type !== 'json') masks?.loaded();
      }
    });
    return { lib: l, settings };
  });
  return lib;
}

export interface PointValues {
  cloud: number | null;
  rain: number | null;
  snow: number | null;
  wind: number | null;
  windDir: number | null;
}

/** Pioggia, neve e vento stesi sul terreno per un modello e un istante. */
export class MeteoLayers {
  private model?: Model;
  private base = '';
  private on = false;
  /** Il vento è la parte più pesante dei dati: si scarica solo se chiesto. */
  private windOn = false;
  private mode: MeteoMode = 'forecast';
  /** File delle ore successive, per la neve fresca. */
  private ahead: string[] = [];
  private freshRun: AbortController | null = null;
  /** Somma in corso o fatta, per modello, zona e ore: la stessa richiesta non ricomincia. */
  private freshJob?: { key: string; done: Promise<void> };
  /** Neve fresca (cm) in un punto, dall'ultima somma. */
  private freshAt?: (lat: number, lng: number) => number;
  /** Avanzamento della somma (ore lette, totale). */
  onFreshProgress: (done: number, total: number) => void = () => undefined;
  private request = 0;
  private drawing: Promise<void> = Promise.resolve();
  /** La libreria, appena caricata (per cambiare finestra subito, senza attese). */
  private lib?: Lib;
  /** Zona [O, S, E, N] di cui si scaricano i dati: la vista con un margine. */
  private area?: [number, number, number, number];

  constructor(
    private readonly map: maplibregl.Map,
    private readonly beforeLayer: () => string | undefined,
    private readonly notify: (text: string) => void,
  ) {
    masks = new MeteoMasks(map, beforeLayer);
    // Usciti dalla zona scaricata si ricarica tutto, altrimenti bastano le frecce.
    map.on('moveend', () => {
      if (this.frame()) this.drawing = this.draw();
      else void this.drawWind();
    });
    map.on('style.load', () => void this.draw());
  }

  /** La libreria si scarica mentre si leggono le ore disponibili. */
  prepare(): void {
    void load().catch(() => undefined);
  }

  async show(model: Model, base: string, ahead: string[] = []): Promise<void> {
    this.on = true;
    this.ahead = ahead;
    this.model = model;
    this.base = base;
    this.drawing = this.draw();
    await this.drawing;
  }

  /** Si risolve quando vento e tessere della vista per l'istante corrente sono arrivati (al più dopo `timeoutMs`). */
  async ready(timeoutMs = 30_000): Promise<void> {
    const until = Date.now() + timeoutMs;
    await this.drawing;
    // Due controlli buoni di fila: tra una tessera e l'altra può non esserci per un attimo niente in attesa.
    for (let ok = 0; this.on && ok < 2 && Date.now() < until; ) {
      await new Promise((done) => setTimeout(done, 150));
      const loaded = [CLOUD, RAIN, SNOW, SIG, DEPTH].every((id) => !this.map.getSource(id) || this.map.isSourceLoaded(id));
      ok = loaded && !masks?.busy ? ok + 1 : 0;
    }
  }

  private removeRaster(id: string): void {
    if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(id)) this.map.removeSource(id);
  }

  setMode(mode: MeteoMode): void {
    this.mode = mode;
    if (mode !== 'fresh') this.stopFresh();
    if (this.map.getLayer(WIND)) this.map.setPaintProperty(WIND, 'line-color', this.windColor());
    if (this.on) this.drawing = this.draw();
  }

  /** Il valore della neve nel punto, in cm (spessore o fresca), o null. */
  async snowAt(lng: number, lat: number): Promise<number | null> {
    if (!this.on) return null;
    if (this.mode === 'fresh') return this.freshAt ? this.freshAt(lat, wrapLng(lng)) : null;
    const { lib: l } = await load();
    const v = await l.getValueFromLatLong(lat, wrapLng(lng), `om://${fieldUrl(this.base, 'snow_depth')}&interpolation=nearest`).catch(() => null);
    return v && Number.isFinite(v.value) ? v.value * 100 : null;
  }

  private stopFresh(): void {
    this.freshRun?.abort();
    this.freshRun = null;
    this.freshJob = undefined;
    this.freshAt = undefined;
    this.removeRaster(FRESH);
  }

  private fresh(): Promise<void> {
    const key = `${this.model?.id}|${this.area?.join(',')}|${this.ahead.join(',')}`;
    if (this.freshJob?.key !== key) {
      const done = this.drawFresh().catch((e: unknown) => {
        // Interrotta da una richiesta più nuova: non è un guasto.
        if (this.freshJob?.key !== key) return;
        this.freshJob = undefined;
        throw e;
      });
      this.freshJob = { key, done };
    }
    return this.freshJob.done;
  }

  /**
   * Somma la neve delle ore successive leggendo i file uno per uno (acqua equivalente dove il modello la dà, altrimenti
   * stimata da precipitazione, temperatura e umidità; 1 mm d'acqua ≈ 1 cm di neve) e la disegna sulla zona scaricata.
   */
  private async drawFresh(): Promise<void> {
    const { lib: l, settings } = await load();
    const model = this.model;
    const domain = settings.domainOptions.find((d) => d.value === model?.id);
    if (!model || !domain || !this.area) return;
    this.freshRun?.abort();
    const run = (this.freshRun = new AbortController());
    const reader = l.getProtocolInstance(settings).omFileReader;
    const ranges = l.getRanges(domain.grid, l.currentBounds);
    const read = async (file: string, variable: string): Promise<Float32Array> => (await reader.readVariable(file, variable, ranges, run.signal, { deltaTimeHours: 1, domain })).values!;
    let sum: Float32Array | undefined;
    let done = 0;
    const queue = [...this.ahead];
    const total = queue.length;
    const worker = async (): Promise<void> => {
      for (let file = queue.shift(); file && !run.signal.aborted; file = queue.shift()) {
        let snow: Float32Array;
        if (model.snow) snow = await read(file, 'snowfall_water_equivalent');
        else {
          const [rain, t, rh] = await Promise.all([read(file, 'precipitation'), read(file, 'temperature_2m'), read(file, 'relative_humidity_2m')]);
          snow = rain.map((mm, i) => mm * snowShare(t[i], rh[i]));
        }
        sum ??= new Float32Array(snow.length);
        for (let i = 0; i < snow.length; i++) sum[i] += snow[i] || 0;
        this.onFreshProgress(++done, total);
      }
    };
    try {
      await Promise.all(Array.from({ length: 4 }, worker));
    } catch (e) {
      if (run.signal.aborted) return;
      throw e;
    }
    if (run.signal.aborted || !sum || !this.area) return;
    const grid = l.GridFactory.create(domain.grid, ranges);
    const values = sum;
    this.freshAt = (lat, lng) => grid.getInterpolatedValue(values, lat, lng, 'nearest');
    const [w, s, e, n] = this.area;
    const box: [number, number, number, number] = [w, Math.max(-85, s), e, Math.min(85, n)];
    const picture = paintBox(box, 512, this.freshAt, FRESH_CM);
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')!.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
    const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [[box[0], box[3]], [box[2], box[3]], [box[2], box[1]], [box[0], box[1]]];
    const url = canvas.toDataURL();
    const src = this.map.getSource(FRESH) as maplibregl.ImageSource | undefined;
    if (src) src.updateImage({ url, coordinates });
    else this.map.addSource(FRESH, { type: 'image', url, coordinates });
    if (!this.map.getLayer(FRESH)) this.map.addLayer({ id: FRESH, type: 'raster', source: FRESH, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } }, this.beforeLayer());
  }

  /** Sui colori pieni del tempo significativo le frecce sono scure; altrimenti colorate per velocità. */
  private windColor(): maplibregl.ExpressionSpecification | string {
    return this.mode === 'significant' ? '#14181f' : (['interpolate', ['linear'], ['get', 'kmh'], ...WIND_STOPS.flat()] as maplibregl.ExpressionSpecification);
  }

  setWind(on: boolean): void {
    this.windOn = on;
    if (on) this.drawing = this.draw();
    else this.removeWind();
  }

  private removeWind(): void {
    this.request++;
    if (this.map.getLayer(WIND)) this.map.removeLayer(WIND);
    if (this.map.getSource(WIND)) this.map.removeSource(WIND);
  }

  hide(): void {
    this.on = false;
    this.area = undefined;
    masks?.hide();
    this.removeWind();
    this.stopFresh();
    for (const id of [DEPTH, SIG, CLOUD, SNOW, RAIN]) this.removeRaster(id);
  }

  /**
   * Limita i dati scaricati alla vista (con un margine) invece che all'intero dominio del modello. True se la zona è
   * cambiata: le tessere già disegnate vanno rifatte.
   */
  private frame(): boolean {
    if (!this.on || !this.lib) return false;
    const b = this.map.getBounds();
    // Entro i limiti del mondo, altrimenti a zoom minimo la vista non starebbe mai nella zona.
    const view = padded([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], 0);
    if (this.area && contains(this.area, view)) return false;
    this.area = padded(view);
    this.lib.updateCurrentBounds(this.area);
    return true;
  }

  private async draw(): Promise<void> {
    if (!this.on || !this.model) return;
    try {
      const { lib: l, settings } = await load();
      const domain = settings.domainOptions.find((d) => d.value === this.model?.id);
      if (!this.on) return;
      this.lib = l;
      this.frame();
      // Prima delle tessere, così il caricamento si vede subito.
      if (domain) masks?.setDomain(l.getDomainBoundary(domain));
      const mode = this.mode;
      // Ogni vista ha i suoi strati: si tolgono quelli delle altre.
      for (const [id, of] of [[CLOUD, 'forecast'], [RAIN, 'forecast'], [SNOW, 'forecast'], [SIG, 'significant'], [DEPTH, 'depth'], [FRESH, 'fresh']] as const) if (of !== mode) this.removeRaster(id);
      if (mode === 'forecast') {
        this.raster(RAIN, 'precipitation');
        // Sotto pioggia e neve, che restano leggibili.
        this.raster(CLOUD, 'cloud_cover', RAIN);
        if (this.model.snow) this.raster(SNOW, 'snowfall_water_equivalent');
        else this.removeRaster(SNOW);
      } else {
        if (mode === 'significant') this.raster(SIG, WEATHER_VARIABLE);
        if (mode === 'depth') this.raster(DEPTH, 'snow_depth');
        // I singoli campi servono ancora per i valori sotto la croce.
        await Promise.all(this.variables().map((v) => this.fetchData(fieldUrl(this.base, v)).catch(() => undefined)));
        if (mode === 'depth') await this.fetchData(fieldUrl(this.base, 'snow_depth'));
        if (mode === 'fresh') await this.fresh();
      }
      await this.drawWind();
    } catch (e) {
      this.notify(`Mappe meteo non disponibili (${e instanceof Error ? e.message : String(e)}).`);
    }
  }

  /** Scarica in anticipo i dati di un altro istante, così la riproduzione e il cursore non aspettano da zero. */
  async warm(base: string): Promise<void> {
    if (!this.on || !this.model) return;
    // Se non riesce si caricherà al momento di mostrarlo.
    await Promise.all(this.variables().map((v) => this.fetchData(fieldUrl(base, v)).catch(() => undefined)));
  }

  /** Piove o nevica in qualche punto attorno al centro della vista; null se non si può dire. */
  async wet(): Promise<boolean | null> {
    if (!this.on || !this.model) return null;
    const { lib: l } = await load();
    const url = `om://${fieldUrl(this.base, 'precipitation')}`;
    const values = await Promise.all(this.grid().map(({ at: [lng, lat] }) => l.getValueFromLatLong(lat, wrapLng(lng), url).catch(() => null)));
    const known = values.flatMap((v) => (v && Number.isFinite(v.value) ? [v.value] : []));
    return known.length ? known.some((v) => v >= RAIN_BREAKS[0]) : null;
  }

  /** I dati di una variabile si caricano chiedendone i metadati e una tessera (la più piccola: non si mostra). */
  private async fetchData(url: string): Promise<void> {
    const { lib: l, settings } = await load();
    const c = this.map.getCenter();
    const z = 4;
    const x = Math.floor(((c.lng + 180) / 360) * 2 ** z);
    const y = Math.floor(((1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
    await l.omProtocol({ url: `om://${url}`, type: 'json' }, new AbortController(), settings);
    await l.omProtocol({ url: `om://${url}&tile_size=64/${z}/${x}/${y}`, type: 'arrayBuffer' }, new AbortController(), settings);
  }

  /** Punti delle frecce attorno al centro della vista; largo per le viste inclinate. */
  private grid(): ReturnType<typeof arrowGrid> {
    return arrowGrid(this.map.getCenter(), this.map.getZoom(), ARROW_PX, 17);
  }

  /**
   * Valori nel punto, dai file già scaricati per la mappa (la stessa cella che si vede colorata): nessuna richiesta in più.
   * null dove il dato non c'è: neve non distinta dal modello, vento con le frecce spente.
   */
  async valuesAt(lng: number, lat: number): Promise<PointValues> {
    const read = async (variable: string, shown: boolean): Promise<{ value: number; direction?: number } | null> => {
      if (!this.on || !shown) return null;
      const { lib: l } = await load();
      const v = await l.getValueFromLatLong(lat, wrapLng(lng), `om://${fieldUrl(this.base, variable)}&interpolation=nearest`).catch(() => null);
      return v && Number.isFinite(v.value) ? v : null;
    };
    const [cloud, rain, snow, wind] = await Promise.all([
      read('cloud_cover', true),
      read('precipitation', true),
      read('snowfall_water_equivalent', Boolean(this.model?.snow)),
      read('wind_speed_10m', this.windOn),
    ]);
    // Il vento dei file è in m/s.
    return { cloud: cloud?.value ?? null, rain: rain?.value ?? null, snow: snow?.value ?? null, wind: wind ? wind.value * 3.6 : null, windDir: wind?.direction ?? null };
  }

  /** Cambia quando i dati scaricati in anticipo non valgono più: modello, zona o frecce del vento. */
  get dataKey(): string {
    return `${this.model?.id}|${this.area?.join(',')}|${this.windOn}|${this.mode}`;
  }

  private variables(): string[] {
    return ['precipitation', ...(this.model?.snow ? ['snowfall_water_equivalent'] : []), 'cloud_cover', ...(this.windOn ? ['wind_speed_10m'] : []), ...(this.mode === 'significant' && this.model?.codes ? ['weather_code'] : []), ...(this.mode === 'depth' ? ['snow_depth'] : [])];
  }

  /**
   * Scarica nella cache dei blocchi i dati di un istante (indice del file e zona della vista), senza decodificarli né
   * disegnarli: quando servirà è già tutto in memoria. `file`: il file datato dell'istante.
   */
  async prefetch(file: string, signal: AbortSignal): Promise<void> {
    const { lib: l, settings } = await load();
    const domain = settings.domainOptions.find((d) => d.value === this.model?.id);
    if (!this.on || !domain) return;
    const reader = l.getProtocolInstance(settings).omFileReader;
    // Le stesse porzioni che leggerà il disegno, così i blocchi coincidono.
    const ranges = l.getRanges(domain.grid, l.currentBounds);
    await Promise.all(this.variables().map((v) => reader.prefetchVariable(file, v, ranges, signal)));
  }

  private raster(id: string, variable: string, under?: string): void {
    if (!this.on) return;
    // Immagini da 256 px ingrandite su tessere da 512: la maglia del modello è di 1–2 km, e il telefono disegna un quarto dei pixel.
    // Celle del modello a tinta piena, senza interpolare tra una e l'altra né sfumare ingrandendo.
    const url = `om://${fieldUrl(this.base, variable)}&tile_size=256&interpolation=nearest`;
    try {
      const src = this.map.getSource(id) as maplibregl.RasterTileSource | undefined;
      if (src) src.setUrl(url);
      else this.map.addSource(id, { type: 'raster', url, tileSize: 512, attribution: OPEN_METEO_ATTRIBUTION });
      if (!this.map.getLayer(id)) this.map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } }, under && this.map.getLayer(under) ? under : this.beforeLayer());
    } catch {
      // Stile non ancora caricato: ci pensa l'evento style.load.
    }
  }

  /** Velocità e direzione lette dai dati su una griglia attorno al centro della vista. */
  private async drawWind(): Promise<void> {
    if (!this.on || !this.windOn || !this.model) return;
    const req = ++this.request;
    const { lib: l } = await load();
    const url = fieldUrl(this.base, 'wind_speed_10m');
    try {
      await this.fetchData(url);
      const points = this.grid();
      const values = await Promise.all(points.map(({ at: [lng, lat] }) => l.getValueFromLatLong(lat, wrapLng(lng), `om://${url}`).catch(() => null)));
      if (req !== this.request || !this.on) return;
      const data: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: values.flatMap((v, k) => {
          if (!v || !Number.isFinite(v.value) || v.direction === undefined) return [];
          const kmh = v.value * 3.6;
          return [{ type: 'Feature' as const, properties: { kmh }, geometry: { type: 'MultiLineString' as const, coordinates: arrowLines(points[k].at[0], points[k].at[1], kmh, v.direction, points[k].spacingM) } }];
        }),
      };
      const src = this.map.getSource(WIND) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else this.map.addSource(WIND, { type: 'geojson', data });
      if (!this.map.getLayer(WIND)) {
        const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
        const width: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['get', 'kmh'], 0, 0.7, 25, 1.1, 50, 1.8, 100, 3.2];
        this.map.addLayer({ id: WIND, type: 'line', source: WIND, layout, paint: { 'line-color': this.windColor(), 'line-width': width } }, this.map.getLayer('label-anchor') ? 'label-anchor' : undefined);
      }
    } catch (e) {
      if (req === this.request) this.notify(`Vento non disponibile (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
}
