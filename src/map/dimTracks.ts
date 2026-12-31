import type * as maplibregl from 'maplibre-gl';

/**
 * Con un itinerario o una traccia scelta, le altre tracce restano appena visibili. I sentieri (cartina di base) non si
 * toccano; la traccia scelta ha strati propri (`route-selected*`, `…-selected*`, `shared-track*`, uscite).
 */
export const DIM = 0.15;
const TRACKS = /^(c2c-(skitour|alpine)-|skitour-(fr|club)-|osm-skitour|osm-mtb|strava-|mytracks-|intervals-)/;
export const isDimmable = (id: string): boolean => TRACKS.test(id) && !id.includes('-selected');

/** Pallini da toccare per scegliere un itinerario: con una traccia scelta spariscono del tutto. */
export const DOT_LAYERS: readonly string[] = ['c2c-skitour-point', 'c2c-alpine-point', 'skitour-fr-start'];

/** Opacità attenuata: un numero si riduce in proporzione (gli strati invisibili restano tali). */
export const dimmed = (opacity: unknown): number => DIM * (typeof opacity === 'number' ? opacity : 1);

type PaintProp = Parameters<maplibregl.Map['setPaintProperty']>[1];
const PROPS: Partial<Record<string, PaintProp[]>> = { line: ['line-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'], symbol: ['text-opacity', 'icon-opacity'] };

interface State {
  owners: Set<object>;
  saved: Map<string, { id: string; prop: PaintProp; original: unknown; value: number }>;
}
const states = new WeakMap<maplibregl.Map, State>();

/** Qualche scheda tiene attenuate le tracce (e nascosti i pallini). */
export const tracksDimmed = (map: maplibregl.Map): boolean => Boolean(states.get(map)?.owners.size);

/** `owner` chiede (o non chiede più) di attenuare le tracce: tornano com'erano quando nessuno lo chiede. */
export function dimTracks(map: maplibregl.Map, owner: object, on: boolean): void {
  let state = states.get(map);
  if (!state) {
    const s: State = { owners: new Set(), saved: new Map() };
    states.set(map, (state = s));
    // Strati aggiunti mentre la scheda è aperta (livello acceso, tracce importate, stile ricostruito).
    map.on('styledata', () => {
      if (s.owners.size) apply(map, s);
    });
  }
  if (on) {
    state.owners.add(owner);
    apply(map, state);
  } else if (state.owners.delete(owner) && !state.owners.size) restore(map, state);
}

function apply(map: maplibregl.Map, state: State): void {
  for (const id of map.getLayersOrder()) {
    if (!isDimmable(id)) continue;
    for (const prop of PROPS[map.getLayer(id)?.type ?? ''] ?? []) {
      const now: unknown = map.getPaintProperty(id, prop);
      const key = `${id}|${prop}`;
      // Senza il controllo su `saved`, un'opacità predefinita (undefined) sembrerebbe già attenuata.
      const saved = state.saved.get(key);
      if (saved && saved.value === now) continue;
      const value = DOT_LAYERS.includes(id) ? 0 : dimmed(now);
      state.saved.set(key, { id, prop, original: now, value });
      map.setPaintProperty(id, prop, value);
    }
  }
}

function restore(map: maplibregl.Map, state: State): void {
  for (const { id, prop, original, value } of state.saved.values()) {
    if (map.getLayer(id) && map.getPaintProperty(id, prop) === value) map.setPaintProperty(id, prop, original as Parameters<maplibregl.Map['setPaintProperty']>[2]);
  }
  state.saved.clear();
}
