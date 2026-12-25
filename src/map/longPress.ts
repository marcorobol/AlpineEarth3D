import type * as maplibregl from 'maplibre-gl';

export const PRESS_MS = 550;
/** Spostamento del dito (px) oltre il quale non è più una pressione ma un trascinamento. */
export const MOVE_PX = 10;

/** Riconosce la pressione ferma e prolungata con un dito solo. Puro: eventi e timer arrivano da fuori. */
export class PressDetector {
  private start: { id: number; x: number; y: number; timer: unknown } | null = null;
  private readonly pointers = new Set<number>();

  constructor(
    private readonly fire: (x: number, y: number) => void,
    private readonly setTimer: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
    private readonly clearTimer: (t: unknown) => void = (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  ) {}

  down(id: number, x: number, y: number): void {
    this.pointers.add(id);
    this.cancel();
    // Due dita (pizzico, rotazione): niente.
    if (this.pointers.size > 1) return;
    const timer = this.setTimer(() => {
      this.start = null;
      this.fire(x, y);
    }, PRESS_MS);
    this.start = { id, x, y, timer };
  }

  move(id: number, x: number, y: number): void {
    if (this.start?.id === id && Math.hypot(x - this.start.x, y - this.start.y) > MOVE_PX) this.cancel();
  }

  up(id: number): void {
    this.pointers.delete(id);
    this.cancel();
  }

  cancel(): void {
    if (this.start) this.clearTimer(this.start.timer);
    this.start = null;
  }
}

/**
 * Pressione prolungata (dito) o clic destro senza trascinare (mouse) sulla mappa. Il «clic» che segue la pressione non
 * arriva alla mappa: non deve aprire anche la scheda di un itinerario o di una zona.
 */
export function onLongPress(map: maplibregl.Map, handler: (at: maplibregl.LngLat) => void): void {
  const canvas = map.getCanvasContainer();
  let swallowUntil = 0;
  let lastTouch = 0;
  const at = (x: number, y: number): maplibregl.LngLat => {
    const r = canvas.getBoundingClientRect();
    return map.unproject([x - r.left, y - r.top]);
  };
  const press = new PressDetector((x, y) => {
    swallowUntil = Date.now() + 1500;
    handler(at(x, y));
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    lastTouch = Date.now();
    // Solo sulla mappa: i segnaposto hanno il loro tocco.
    if (e.target !== map.getCanvas()) return;
    press.down(e.pointerId, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => press.move(e.pointerId, e.clientX, e.clientY));
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => press.up(e.pointerId));
  map.getContainer().addEventListener(
    'click',
    (e) => {
      if (Date.now() < swallowUntil) {
        e.stopPropagation();
        swallowUntil = 0;
      }
    },
    true,
  );
  // Android manda anche «contextmenu» alla pressione prolungata: quello del tocco si ignora.
  map.on('contextmenu', (e) => {
    if (Date.now() - lastTouch > 2000) handler(e.lngLat);
  });
}
