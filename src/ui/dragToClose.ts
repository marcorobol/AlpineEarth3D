/** Larghezza sotto cui menu e schede diventano fogli in basso (come in style.css). */
export const SMALL_SCREEN = '(max-width: 760px)';

/**
 * Foglio in basso sugli schermi piccoli: trascinando `handle` verso il basso il `sheet` segue il dito e, oltre
 * 80 px, `close()`. I pulsanti nella maniglia restano cliccabili. Usato dal menu Livelli e dalla scheda itinerario.
 */
export function dragToClose(handle: HTMLElement, sheet: HTMLElement, close: () => void): void {
  let start: { y: number; id: number } | null = null;
  handle.addEventListener('pointerdown', (e) => {
    if (!matchMedia(SMALL_SCREEN).matches || (e.target as HTMLElement).closest('button, a')) return;
    start = { y: e.clientY, id: e.pointerId };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (start?.id !== e.pointerId) return;
    sheet.style.transform = `translateY(${Math.max(0, e.clientY - start.y)}px)`;
  });
  const end = (e: PointerEvent) => {
    if (start?.id !== e.pointerId) return;
    const dy = e.clientY - start.y;
    start = null;
    sheet.style.transform = '';
    if (dy > 80) close();
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
