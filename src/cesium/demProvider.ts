import { Credit, Event as CEvent, Rectangle, WebMercatorTilingScheme, type ImageryProvider } from 'cesium';
import { Semaphore } from '../lib/async';
import { HD_TILE_SIZE } from '../dem/hdDem';

/**
 * Strato di immagini per Cesium da tessere derivate dal DEM (pendenze, ombre del sole): le stesse funzioni che in
 * MapLibre stanno dietro i protocolli `hdslope://` e `hdshadow://`. Cesium non ha protocolli personalizzati: qui
 * `build(z, x, y)` restituisce il PNG della tessera e il provider lo decodifica. Le tessere superate (la funzione
 * rifiuta) restano senza immagine: lo strato viene comunque sostituito dal nuovo.
 */
export class DemRasterProvider {
  readonly tilingScheme = new WebMercatorTilingScheme();
  readonly rectangle: Rectangle = this.tilingScheme.rectangle;
  readonly tileWidth = HD_TILE_SIZE;
  readonly tileHeight = HD_TILE_SIZE;
  readonly maximumLevel: number | undefined;
  readonly minimumLevel: number;
  readonly tileDiscardPolicy = undefined as never;
  readonly errorEvent = new CEvent();
  readonly credit: Credit;
  readonly proxy = undefined as never;
  readonly hasAlphaChannel = true;

  /** Poche tessere alla volta e con il thread libero tra l'una e l'altra: Cesium chiede subito tutti i livelli visibili. */
  private readonly gate = new Semaphore(2);

  constructor(
    private readonly build: (z: number, x: number, y: number) => Promise<ArrayBuffer>,
    opts: { minimumLevel: number; maximumLevel?: number; credit?: string },
  ) {
    this.minimumLevel = opts.minimumLevel;
    this.maximumLevel = opts.maximumLevel;
    this.credit = new Credit(opts.credit ?? '', false);
  }

  getTileCredits(): Credit[] {
    return [];
  }

  requestImage(x: number, y: number, level: number): Promise<ImageBitmap> | undefined {
    if (level < this.minimumLevel) return undefined;
    return this.gate.run(async () => {
      await new Promise<void>((r) => setTimeout(r, 0));
      const buf = await this.build(level, x, y);
      return createImageBitmap(new Blob([buf], { type: 'image/png' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); // come le immagini che Cesium carica da sé
    });
  }

  pickFeatures(): undefined {
    return undefined;
  }

  /** Per `new ImageryLayer(...)`: il tipo di Cesium è una classe, questo oggetto ne rispetta il contratto. */
  asProvider(): ImageryProvider {
    return this as unknown as ImageryProvider;
  }
}
