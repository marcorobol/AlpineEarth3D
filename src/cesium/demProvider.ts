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
  readonly tileWidth: number;
  readonly tileHeight: number;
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
    private readonly build: (z: number, x: number, y: number) => Promise<ArrayBuffer | OffscreenCanvas>,
    opts: { minimumLevel: number; maximumLevel?: number; credit?: string; tileSize?: number },
  ) {
    this.tileWidth = this.tileHeight = opts.tileSize ?? HD_TILE_SIZE;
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
      const out = await this.build(level, x, y);
      // Come le immagini che Cesium carica da sé: capovolte, perché la texture si legge dal basso.
      if (out instanceof OffscreenCanvas) return createImageBitmap(out, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
      return createImageBitmap(new Blob([out], { type: 'image/png' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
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
