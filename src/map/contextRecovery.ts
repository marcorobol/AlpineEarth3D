/**
 * Il telefono può togliere la memoria grafica all'app in sottofondo. Al ritorno MapLibre 6.21, con il terreno 3D, riusa
 * oggetti WebGL del contesto perso: sul rilievo compare l'atlante dei caratteri (lettere sfocate in bianco e nero) e
 * resta così (riprodotto il 2026-12-24 con WEBGL_lose_context). Si ricarica la pagina: inquadratura (hash) e strati
 * (localStorage) restano. Al più una volta ogni MIN_GAP_MS, per non ricaricare in ciclo.
 */
export const MIN_GAP_MS = 30_000;
const KEY = 'ae3d-context-reload';

export function reloadAfterContextLoss(
  store: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage,
  reload: () => void = () => location.reload(),
  now: number = Date.now(),
): boolean {
  if (now - Number(store.getItem(KEY) ?? 0) < MIN_GAP_MS) return false;
  store.setItem(KEY, String(now));
  reload();
  return true;
}
