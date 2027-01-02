import { HD_DEM, WORKER_URL } from '../config/sources';
import { cellsFor, decodeField, FIELD_WEATHER, fieldPath, GRID, joinGroups, mergePatches, requestsFor, type Patch } from './field';
import type { PhaseRaster } from './phaseGpu';
import { gpuDraws, PHASE_PROTOCOL, setPhaseField, smoothCode, type Field } from './phaseTiles';
import { blendValues } from './tween';
import * as maplibregl from 'maplibre-gl';
import type { OmProtocolSettings } from '@openmeteo/weather-map-layer';
import { OPEN_METEO_ATTRIBUTION } from './openMeteo';
import { arrowGrid, contains, drawsOnTerrain, fieldUrl, padded, wrapLng, type Model } from './maps';
import { MeteoMasks } from './masks';
import { WindFlow, type WindSample } from './windFlow';
import { DEPTH_CM, FRESH_CM, paintBox, SNOW_SCALE } from './snow';
import { isView, VIEWS, type View, type ViewMode } from './views';
import { CLOUD_BREAKS, CLOUD_COLORS, snowShare, WEATHER_RGBA, WEATHER_VARIABLE, weatherClass } from './significant';

const CLOUD = 'meteo-cloud';
const RAIN = 'meteo-rain';
const SNOW = 'meteo-snow';
/** Tempo significativo: il campo unico che, quando è scelto, prende il posto di nuvole, pioggia e neve. */
const SIG = 'meteo-sig';
/** Dove sta la griglia di un riquadro del Worker. */
const patchPlace = (p: Patch): Omit<PhaseRaster, 'layers'> => ({ lonMin: GRID.lonMin + p.x0 * GRID.dx, latMin: GRID.latMin + p.y0 * GRID.dy, dx: GRID.dx * p.step, dy: GRID.dy * p.step, nx: p.nx, ny: p.ny });
const patchGrid = (l: Lib, p: Patch): ReturnType<Lib['GridFactory']['create']> => {
  const { lonMin, latMin, dx, dy, nx, ny } = patchPlace(p);
  return l.GridFactory.create({ type: 'regular', nx, ny, lonMin, latMin, dx, dy }, [{ start: 0, end: ny }, { start: 0, end: nx }]);
};

/** Scie sopra il tempo significativo. */
const OVERLAY: { breaks: number[]; colors: [number, number, number][] } = { breaks: [0], colors: [[34, 40, 56]] };
/** Le viste a una sola variabile (views.ts e spessore della neve). */
const VIEW = 'meteo-view';
const FRESH = 'meteo-fresh';

/** Cosa mostra la mappa, una vista alla volta. */
export type MeteoMode = 'forecast' | 'significant' | ViewMode | 'depth' | 'fresh';
/** Attesa massima di un riquadro preparato dal Worker (di norma 2–3 s la prima volta). */
const FIELD_TIMEOUT_MS = 8_000;
/** Passi tra un'ora e la successiva e durata di ognuno: circa 1 s per ora. */
const TWEEN_STEPS = 8;
const TWEEN_MS = 130;
interface PhaseData {
  grid: ReturnType<Lib['GridFactory']['create']>;
  values: Map<string, Float32Array>;
  place?: Omit<PhaseRaster, 'layers'>;
}
/** Passo (pixel) tra i punti in cui si cerca pioggia attorno al centro. */
const ARROW_PX = 24;

type Lib = typeof import('@openmeteo/weather-map-layer');
type Rgba = [number, number, number, number];

export const RAIN_BREAKS = [0.1, 0.5, 1, 2, 4, 8, 15];
export const RAIN_COLORS: Rgba[] = [[158, 210, 255, 0.55], [104, 175, 250, 0.65], [58, 132, 240, 0.72], [30, 92, 214, 0.78], [22, 60, 170, 0.83], [16, 36, 128, 0.88], [70, 16, 120, 0.9]];
export const SNOW_COLORS: Rgba[] = [[232, 220, 255, 0.6], [209, 188, 252, 0.7], [184, 154, 245, 0.76], [158, 118, 232, 0.82], [132, 84, 212, 0.86], [106, 54, 184, 0.9], [84, 30, 150, 0.92]];


/** Dalle variabili del file (tutte sulla stessa griglia) alla categoria di ogni cella. */
/** La stessa variabile senza il codice del tempo, per i modelli di cui non si usa (anche se il file lo contiene). */
const NO_CODE_VARIABLE = `${WEATHER_VARIABLE}_nocode`;

function weatherRule(useCode: boolean): import('@openmeteo/weather-map-layer').VariableDerivationRule {
  /** Se il file non distingue la neve, la si stima dall'aria a 2 m. */
  const AIR = ['temperature_2m', 'relative_humidity_2m'];
  const extras = (stored: ReadonlySet<string>): string[] => [
    ...['snowfall_water_equivalent', ...(useCode ? ['weather_code'] : []), 'cloud_cover_low'].filter((v) => stored.has(v)),
    // Il CAPE serve solo a stimare i temporali dove manca il codice del tempo.
    ...(!(useCode && stored.has('weather_code')) && stored.has('cape') ? ['cape'] : []),
    ...(!stored.has('snowfall_water_equivalent') && AIR.every((v) => stored.has(v)) ? AIR : []),
  ];
  return {
    pattern: new RegExp(`^${useCode ? WEATHER_VARIABLE : NO_CODE_VARIABLE}$`),
    provides: { directions: false, barbs: false },
    // La precipitazione nei file è la somma sul passo (1, 3 o 6 ore).
    usesDeltaTime: true,
    scaleFactor: 1,
    getSourceVars: ({ stored }) => ['precipitation', 'cloud_cover', ...extras(stored)],
    process: ([rain, cloud, ...rest], { stored, deltaTimeHours }) => {
      const of = new Map(extras(stored).map((name, i) => [name, rest[i]]));
      const [snow, code, low, cape, t, rh] = ['snowfall_water_equivalent', 'weather_code', 'cloud_cover_low', 'cape', ...AIR].map((name) => of.get(name));
      const hours = deltaTimeHours ?? 1;
      const snowAt = (i: number): number => (snow ? snow[i] / hours : t && rh ? (rain[i] / hours) * snowShare(t[i], rh[i]) : NaN);
      return { values: rain.map((mm, i) => weatherClass({ rain: mm / hours, cloud: cloud[i], snow: snowAt(i), code: code ? code[i] : NaN, low: low?.[i], cape: cape?.[i] })), directions: undefined };
    },
  };
}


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
    const fileReaderConfig = { ...d.fileReaderConfig, cache: new reader.LruBlockCache(128 * 1024, 384), derivationRules: [weatherRule(true), weatherRule(false), ...l.defaultDerivationRules] };
    const settings: OmProtocolSettings = { ...d, fileReaderConfig, maxStatesWithData: 9, colorScales: { ...d.colorScales, precipitation: scale(RAIN_COLORS), snowfall_water_equivalent: scale(SNOW_COLORS), cloud_cover: scale(CLOUD_COLORS, CLOUD_BREAKS, '%') } };
    // Una scala per ogni vista, nelle unità dei file.
    for (const v of Object.values(VIEWS) as View[]) {
      const colors = v.colors.map(([r, g, b]): Rgba => [r, g, b, 0.82]);
      settings.colorScales[v.variable] = { type: 'breakpoint', unit: '', breakpoints: [...(v.clearBelow ? [-1e9] : []), ...v.breaks.map((x) => x * v.toFile)], colors: v.clearBelow ? [[255, 255, 255, 0], ...colors] : colors };
    }
    // Spessore nei file in metri.
    settings.colorScales.snow_depth = { type: 'breakpoint', unit: 'm', breakpoints: [0, ...DEPTH_CM.map((cm) => cm / 100)], colors: [[255, 255, 255, 0], ...SNOW_SCALE.map(([r, g, b]): Rgba => [r, g, b, 0.88])] };
    // Una categoria per colore: le soglie sono i numeri delle categorie.
    for (const v of [WEATHER_VARIABLE, NO_CODE_VARIABLE]) settings.colorScales[v] = { type: 'breakpoint', unit: '', breakpoints: WEATHER_RGBA.map((_, i) => i), colors: WEATHER_RGBA };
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

/** Pioggia, neve e vento stesi sul terreno per un modello e un istante. */
export class MeteoLayers {
  private model?: Model;
  private base = '';
  private on = false;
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
  private readonly flow: WindFlow;
  private windSample?: WindSample;
  /** Le scie del vento anche sopra il tempo significativo (scelta dell'utente). */
  private windOverlay = false;
  /** Le griglie dell'ora mostrata, per passare per gradi alla successiva. */
  private phaseNow?: PhaseData;
  /** I dati del vento sono cambiati, o il centro della vista. */
  onWind: () => void = () => undefined;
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
    this.flow = new WindFlow(map);
    // Usciti dalla zona scaricata si ricarica tutto, altrimenti bastano le frecce.
    map.on('moveend', () => {
      // La neve fresca si ridisegna solo se si esce dalla zona, come il resto.
      if (this.frame()) this.drawing = this.draw();
      else this.onWind();
      // I puntini hanno una misura fissa a schermo: cambiando zoom si ridisegnano.
      if (this.on && this.isPhase() && Math.abs(this.map.getZoom() - this.paintedZoom) > 0.3) (this.map.getSource(SIG) as maplibregl.RasterTileSource).setTiles(this.phaseUrls());
    });
    map.on('style.load', () => void this.draw());
  }

  /** La libreria si scarica mentre si leggono le ore disponibili. */
  prepare(): void {
    void load().catch(() => undefined);
  }

  /** File datato dell'istante, per le tessere calcolate sul terreno. */
  private file = '';
  /** Ore coperte dal passo mostrato (1, 3 o 6): la precipitazione nei file è la loro somma. */
  private hours = 1;
  private phaseCount = 0;
  /** Zoom della mappa per cui sono disegnati i puntini. */
  private paintedZoom = 0;

  async show(model: Model, base: string, ahead: string[] = [], file = this.file, hours = this.hours): Promise<void> {
    this.file = file;
    this.hours = hours;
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
      const loaded = [CLOUD, RAIN, SNOW, SIG, VIEW].every((id) => !this.map.getSource(id) || this.map.isSourceLoaded(id));
      ok = loaded && !masks?.busy ? ok + 1 : 0;
    }
  }

  /** Le tessere della vista sono arrivate, al più dopo `ms`: per seguire la timeline mentre scorre. */
  async drawn(ms: number): Promise<void> {
    const until = Date.now() + ms;
    await this.drawing;
    do await new Promise((done) => setTimeout(done, 60));
    while (this.on && masks?.busy && Date.now() < until);
  }

  private removeRaster(id: string): void {
    if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(id)) this.map.removeSource(id);
  }

  setMode(mode: MeteoMode): void {
    this.mode = mode;
    if (mode !== 'fresh') this.stopFresh();
    if (mode !== 'wind' && mode !== 'gusts') this.removeWind();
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

  setWindOverlay(on: boolean): void {
    if (on === this.windOverlay) return;
    this.windOverlay = on;
    if (this.mode !== 'significant') return;
    if (!on) this.removeWind();
    if (this.on) this.drawing = this.draw();
  }

  /** La vista ha le scie: vento, raffiche, o il tempo significativo con il vento. */
  get windShown(): boolean {
    return this.mode === 'wind' || this.mode === 'gusts' || (this.mode === 'significant' && this.windOverlay);
  }

  private removeWind(): void {
    this.request++;
    this.windSample = undefined;
    this.flow.hide();
  }

  hide(): void {
    this.on = false;
    this.area = undefined;
    masks?.hide();
    this.removeWind();
    this.stopFresh();
    for (const id of [VIEW, SIG, CLOUD, SNOW, RAIN]) this.removeRaster(id);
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
      const kind = isView(mode) || mode === 'depth' ? 'view' : mode;
      for (const [id, of] of [[CLOUD, 'forecast'], [RAIN, 'forecast'], [SNOW, 'forecast'], [SIG, 'significant'], [VIEW, 'view'], [FRESH, 'fresh']] as const) if (of !== kind) this.removeRaster(id);
      if (mode === 'forecast') {
        this.raster(RAIN, 'precipitation');
        // Sotto pioggia e neve, che restano leggibili.
        this.raster(CLOUD, 'cloud_cover', RAIN);
        if (this.model.snow) this.raster(SNOW, 'snowfall_water_equivalent');
        else this.removeRaster(SNOW);
      } else if (mode === 'significant') {
        if (drawsOnTerrain(this.model) && this.file) await this.drawPhase();
        else {
          // Arrivando da un modello con la quota neve la sorgente è di altro tipo.
          if (this.isPhase()) this.removeRaster(SIG);
          this.raster(SIG, this.model.codes ? WEATHER_VARIABLE : NO_CODE_VARIABLE);
        }
      }
      else if (mode === 'fresh') await this.fresh();
      // Vento e raffiche non hanno fondo: solo le scie.
      else if (mode === 'wind' || mode === 'gusts') this.removeRaster(VIEW);
      else this.raster(VIEW, mode === 'depth' ? 'snow_depth' : VIEWS[mode].variable);
      if (this.windShown) await this.drawWind();
    } catch (e) {
      this.notify(`Mappe meteo non disponibili (${e instanceof Error ? e.message : String(e)}).`);
    }
  }

  /** Scarica in anticipo i dati di un altro istante, così la riproduzione e il cursore non aspettano da zero. */
  async warm(base: string, file: string): Promise<void> {
    if (!this.on || !this.model || this.mode === 'fresh') return;
    const patch = this.patch(file, this.fieldVariables());
    if (patch) return void (await patch.catch(() => undefined));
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

  /** Punti attorno al centro della vista; largo per le viste inclinate. */
  private grid(): ReturnType<typeof arrowGrid> {
    return arrowGrid(this.map.getCenter(), this.map.getZoom(), ARROW_PX, 23);
  }

  /** Cambia quando i dati scaricati in anticipo non valgono più: modello, zona o vista. */
  get dataKey(): string {
    return `${this.model?.id}|${this.area?.join(',')}|${this.mode}`;
  }

  /** Le variabili dei file che servono alla vista scelta. */
  private variables(): string[] {
    const snow = this.model?.snow ? ['snowfall_water_equivalent'] : [];
    const air = ['temperature_2m', 'relative_humidity_2m'];
    if (this.mode === 'gusts') return [VIEWS.gusts.variable, VIEWS.wind.variable];
    if (isView(this.mode)) return [VIEWS[this.mode].variable];
    switch (this.mode) {
      case 'significant':
        if (this.model && drawsOnTerrain(this.model))
          return ['precipitation', 'cloud_cover', ...(this.model.heights ? ['snowfall_height'] : []), ...(this.model.snow ? snow : []), ...(this.model.codes ? ['weather_code'] : []), ...(this.model.convection ? ['cloud_cover_low', ...(this.model.codes ? [] : ['cape'])] : [])];
        return ['precipitation', 'cloud_cover', ...(this.model?.snow ? snow : air), ...(this.model?.codes ? ['weather_code'] : []), ...(this.model?.convection ? ['cloud_cover_low', ...(this.model.codes ? [] : ['cape'])] : [])];
      case 'depth':
        return ['snow_depth'];
      case 'fresh':
        return this.model?.snow ? snow : ['precipitation', ...air];
      default:
        return ['precipitation', ...snow, 'cloud_cover'];
    }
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
    const patch = this.patch(file, this.fieldVariables(), signal);
    if (patch) {
      // Nelle viste larghe il Worker non ha il vento: anche quello va scaricato in anticipo, dai file.
      const wind = this.windShown && this.area && cellsFor(this.area)[0] === 'alpi10' ? ['wind_speed_10m'] : [];
      const ranges = l.getRanges(domain.grid, l.currentBounds);
      return void (await Promise.all([patch, ...wind.map((v) => reader.prefetchVariable(file, v, ranges, signal))]));
    }
    // Le stesse porzioni che leggerà il disegno, così i blocchi coincidono.
    const ranges = l.getRanges(domain.grid, l.currentBounds);
    const extra = this.mode === 'significant' && this.windOverlay ? ['wind_speed_10m'] : [];
    await Promise.all([...this.variables(), ...extra].map((v) => reader.prefetchVariable(file, v, ranges, signal)));
  }

  /** I riquadri della zona preparati dal Worker, uniti; undefined se non ci sono per questo modello. */
  private patch(file: string, wanted: readonly string[], signal?: AbortSignal): Promise<Patch> | undefined {
    if (!WORKER_URL || !this.area || !wanted.length) return;
    const cells = cellsFor(this.area).map((cell) => requestsFor(cell, wanted).map((group) => fieldPath(file, cell, group)));
    // Nessuna richiesta: il vento nelle viste larghe, che il Worker non ha.
    if (!cells.length || !cells.every((paths) => paths.length && paths.every((p) => p !== null))) return;
    const get = async (path: string): Promise<Patch> => {
      // Se il Worker non risponde si passa ai file.
      const limit = AbortSignal.timeout(FIELD_TIMEOUT_MS);
      const res = await fetch(`${WORKER_URL}${path}`, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return decodeField(await res.arrayBuffer());
    };
    return Promise.all(cells.map((paths) => Promise.all(paths.map((p) => get(p!))).then(joinGroups))).then(mergePatches);
  }

  /** Indirizzi nuovi per le tessere calcolate, con lo zoom a cui dimensionare i puntini. */
  private phaseUrls(): string[] {
    this.paintedZoom = this.map.getZoom();
    return [`${PHASE_PROTOCOL}://{z}/{x}/{y}?k=${++this.phaseCount}&zoom=${this.paintedZoom.toFixed(2)}`];
  }

  private isPhase(): boolean {
    const src = this.map.getSource(SIG) as maplibregl.RasterTileSource | undefined;
    return src?.tiles?.[0]?.startsWith(PHASE_PROTOCOL) ?? false;
  }

  /** Le griglie di un istante, con le quantità per ora; dal Worker se c'è, altrimenti dai file. */
  private async loadPhase(file: string, hours: number): Promise<PhaseData | null> {
    const { lib: l, settings } = await load();
    const model = this.model;
    const domain = settings.domainOptions.find((d) => d.value === model?.id);
    if (!model || !domain || !this.area) return null;
    const read = async (): Promise<{ grid: ReturnType<Lib['GridFactory']['create']>; values: Map<string, Float32Array>; at?: Omit<PhaseRaster, 'layers'> }> => {
      const reader = l.getProtocolInstance(settings).omFileReader;
      const ranges = l.getRanges(domain.grid, l.currentBounds);
      const values = new Map(
        await Promise.all(this.variables().map(async (v) => [v, (await reader.readVariable(file, v, ranges, undefined, { deltaTimeHours: 1, domain })).values!] as const)),
      );
      const g = domain.grid;
      // Solo le griglie regolari in latitudine e longitudine si disegnano con la scheda grafica.
      const at = g.type === 'regular' && g.dx && g.dy ? { lonMin: g.lonMin! + g.dx * ranges[1].start, latMin: g.latMin! + g.dy * ranges[0].start, dx: g.dx, dy: g.dy, nx: ranges[1].end - ranges[1].start, ny: ranges[0].end - ranges[0].start } : undefined;
      return { grid: l.GridFactory.create(domain.grid, ranges), values, at };
    };
    // Dal Worker se c'è; se non risponde, dai file come per gli altri modelli.
    const patch = await this.patch(file, FIELD_WEATHER)?.catch((e: unknown) => void console.warn('riquadri del Worker non disponibili', e));
    const { grid, values, at: place } = patch
      ? { grid: patchGrid(l, patch), at: patchPlace(patch), values: patch.values }
      : await read();
    for (const v of ['precipitation', 'snowfall_water_equivalent']) {
      const data = values.get(v);
      if (data && hours !== 1) values.set(v, data.map((mm) => mm / hours));
    }
    return { grid, values, place };
  }

  /** I campi del modello per le tessere calcolate sul terreno (phaseTiles.ts). */
  private async drawPhase(): Promise<void> {
    const file = this.file;
    const model = this.model;
    const data = await this.loadPhase(file, this.hours);
    // Nel frattempo si è passati a un'altra ora, vista o modello.
    if (!data || file !== this.file || model !== this.model || !this.on || this.mode !== 'significant') return;
    this.phaseNow = data;
    this.showPhase(data);
  }

  private showPhase({ grid, values, place }: PhaseData): void {
    const none = (): number => NaN;
    const at = (data: Float32Array | undefined, method: 'nearest' | 'linear' = 'linear'): Field => (data ? (lat, lng) => grid.getInterpolatedValue(data, lat, lng, method) : none);
    const code = values.get('weather_code');
    setPhaseField({
      rain: at(values.get('precipitation')),
      snow: at(values.get('snowfall_water_equivalent')),
      snowline: at(values.get('snowfall_height')),
      cloud: at(values.get('cloud_cover')),
      low: at(values.get('cloud_cover_low')),
      code: code ? smoothCode(at(code, 'nearest'), at(code.map((c) => (c === 45 ? 1 : 0))), at(code.map((c) => (c === 48 ? 1 : 0)))) : none,
      cape: at(values.get('cape')),
      raster: place && {
        ...place,
        layers: { rain: values.get('precipitation'), snow: values.get('snowfall_water_equivalent'), snowline: values.get('snowfall_height'), cloud: values.get('cloud_cover'), low: values.get('cloud_cover_low'), cape: values.get('cape'), code },
      },
    });
    // La rotella di caricamento aspetterebbe una tessera dei file del modello, che qui non si chiede.
    masks?.loaded();
    const tiles = this.phaseUrls();
    if (this.isPhase()) return void (this.map.getSource(SIG) as maplibregl.RasterTileSource).setTiles(tiles);
    this.removeRaster(SIG);
    // Passo doppio e arrotondamento del terreno, come le pendenze: le stesse tessere del DEM, nessuna richiesta in più.
    this.map.addSource(SIG, { type: 'raster', tiles, tileSize: 512, maxzoom: HD_DEM.maxzoom, attribution: OPEN_METEO_ATTRIBUTION });
    (this.map.getSource(SIG) as maplibregl.RasterTileSource).roundZoom = false;
    // Sotto l'ombreggiatura, che così resta sopra i colori: si leggono i versanti.
    this.map.addLayer({ id: SIG, type: 'raster', source: SIG, paint: { 'raster-fade-duration': 0 } }, this.map.getLayer('hillshade') ? 'hillshade' : this.beforeLayer());
  }

  /**
   * Dall'ora mostrata a quella di `file` per gradi, interpolando i dati del modello (riproduzione). False se non si può
   * (altra vista, disegno senza scheda grafica, griglia diversa): allora l'ora cambia di scatto, come prima.
   */
  async tween(file: string, hours: number, alive: () => boolean, onStep: (fraction: number) => void = () => undefined): Promise<boolean> {
    const from = this.phaseNow;
    if (!from?.place || !this.on || this.mode !== 'significant' || !gpuDraws()) return false;
    const to = await this.loadPhase(file, hours).catch(() => null);
    if (!to?.place || JSON.stringify(to.place) !== JSON.stringify(from.place)) return false;
    for (let k = 1; k < TWEEN_STEPS; k++) {
      if (!alive() || this.phaseNow !== from) break;
      const t0 = performance.now();
      onStep(k / TWEEN_STEPS);
      this.showPhase({ ...from, values: blendValues(from.values, to.values, k / TWEEN_STEPS) });
      await this.drawn(TWEEN_MS);
      await new Promise((done) => setTimeout(done, Math.max(0, TWEEN_MS - (performance.now() - t0))));
    }
    return true;
  }

  /** Dopo una riproduzione interrotta a metà, torna l'ora esatta. */
  redrawPhase(): void {
    if (this.phaseNow && this.on && this.mode === 'significant') this.showPhase(this.phaseNow);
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

  /** Le variabili del vento che servono alla vista. */
  private windVariables(): string[] {
    return ['wind_speed_10m', 'wind_direction_10m', ...(this.mode === 'gusts' ? ['wind_gusts_10m'] : [])];
  }

  /** Le variabili che la vista può avere dal Worker; vuote per le viste che leggono i file. */
  private fieldVariables(): string[] {
    if (this.mode === 'significant') return [...FIELD_WEATHER, ...(this.windOverlay ? this.windVariables() : [])];
    return this.windShown ? this.windVariables() : [];
  }

  /** Velocità e direzione dal Worker o dai file, date alle scie (windFlow.ts); per le raffiche la direzione è del vento medio. */
  private async drawWind(): Promise<void> {
    const mode = this.mode;
    if (!this.on || !this.windShown) return;
    const req = ++this.request;
    const { lib: l, settings } = await load();
    const model = this.model;
    const domain = settings.domainOptions.find((d) => d.value === model?.id);
    if (!model || !domain || !this.area) return;
    const file = this.file;
    // Dal Worker se c'è; se non risponde, dai file.
    const patch = await this.patch(file, this.windVariables())?.catch((e: unknown) => void console.warn('vento del Worker non disponibile', e));
    let grid: ReturnType<Lib['GridFactory']['create']>;
    let speed10: Float32Array | undefined;
    let directions: Float32Array | undefined;
    let gusts: Float32Array | undefined;
    if (patch) {
      grid = patchGrid(l, patch);
      speed10 = patch.values.get('wind_speed_10m');
      directions = patch.values.get('wind_direction_10m');
      gusts = patch.values.get('wind_gusts_10m');
    } else {
      const reader = l.getProtocolInstance(settings).omFileReader;
      const ranges = l.getRanges(domain.grid, l.currentBounds);
      const read = (variable: string) => reader.readVariable(file, variable, ranges, undefined, { deltaTimeHours: 1, domain });
      const [wind, gust] = await Promise.all([read('wind_speed_10m'), mode === 'gusts' ? read('wind_gusts_10m') : undefined]);
      grid = l.GridFactory.create(domain.grid, ranges);
      speed10 = wind.values;
      directions = wind.directions;
      gusts = gust?.values;
    }
    if (req !== this.request || file !== this.file || !this.on || this.mode !== mode || !speed10 || !directions) return;
    // La direzione è quella da cui viene; si sfumano le componenti, non gli angoli.
    const u = new Float32Array(speed10.length);
    const v = new Float32Array(speed10.length);
    for (let i = 0; i < u.length; i++) {
      const from = (directions[i] * Math.PI) / 180;
      u[i] = -speed10[i] * Math.sin(from);
      v[i] = -speed10[i] * Math.cos(from);
    }
    const speed = mode === 'gusts' && gusts ? gusts : speed10;
    this.windSample = (lat, lng) => {
      const at = (data: Float32Array): number => grid.getInterpolatedValue(data, lat, wrapLng(lng), 'linear');
      const out = { u: at(u), v: at(v), kmh: at(speed) * 3.6 };
      return Number.isFinite(out.u) && Number.isFinite(out.v) && Number.isFinite(out.kmh) ? out : null;
    };
    // Sopra il significativo un colore solo e scuro: i colori delle intensità si confonderebbero con pioggia e neve.
    const view = mode === 'wind' || mode === 'gusts' ? VIEWS[mode] : OVERLAY;
    this.flow.show(this.windSample, view.breaks, view.colors);
    // Nessuna tessera dei file del modello: la rotella non le aspetti.
    if (mode !== 'significant') masks?.loaded();
    this.onWind();
  }

  /** Vento o raffica (km/h) nel punto, con la direzione da cui viene; null senza dati. */
  windAt(lng: number, lat: number): { kmh: number; from: number } | null {
    const w = this.windSample?.(lat, lng);
    return w ? { kmh: w.kmh, from: (((Math.atan2(-w.u, -w.v) * 180) / Math.PI) + 360) % 360 } : null;
  }
}
