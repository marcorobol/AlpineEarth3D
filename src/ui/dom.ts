type Child = Node | string | null | undefined | false;

/** Crea un elemento con proprietà/attributi e figli. Le chiavi `data-*`/`aria-*` diventano attributi. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role' || k === 'for') e.setAttribute(k, String(v));
    else if (k === 'class') e.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of children) if (c) e.append(c);
  return e;
}

/** SVG inline da stringa (icone statiche definite nel codice). */
export function svg(markup: string): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as SVGElement;
}

export const fmt = {
  m: (v: number): string => `${Math.round(v).toLocaleString('it-IT')} m`,
  res: (m?: number): string => (m === undefined ? 'n.d.' : m < 1 ? `${Math.round(m * 100)} cm` : `${m.toLocaleString('it-IT', { maximumFractionDigits: m < 10 ? 1 : 0 })} m`),
  coord: (lat: number, lng: number): string => `${lat.toFixed(4)}° N  ${lng.toFixed(4)}° E`,
};
