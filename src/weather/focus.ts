import type * as maplibregl from 'maplibre-gl';

type PaintProp = Parameters<maplibregl.Map['setPaintProperty']>[1];
type PaintValue = Parameters<maplibregl.Map['setPaintProperty']>[2];

/** Strati nascosti con il meteo aperto: restano foto o cartina, rilievo, nomi e strade. */
const HIDE = /^(trail-|road-track|osm-|c2c|skitour|ridge-osm|slope$|shadow$|topo-rock|topo-landcover|topo-landuse|contour|avalanche|snow-|mytracks|strava|route-selected|route-critical|shared-track|outing)/;

/** Base di un solo verde chiaro, perché i colori del meteo risaltino: distinto dal grigio delle nuvole, e con acqua e strade neutre (si confondevano con pioggia e vento). */
const NEUTRAL: [layer: string, property: string, value: string | number][] = [
  ['background', 'background-color', '#d5e3c4'],
  ['topo-water', 'fill-color', '#bfc3c6'],
  ['topo-waterway', 'line-color', '#a9aeb2'],
  ['road-major', 'line-color', '#ffffff'],
  ['road-major-casing', 'line-color', '#7f8d74'],
  ['road-minor', 'line-color', '#ffffff'],
  ['road-minor-casing', 'line-color', '#8c9a80'],
  ['hillshade', 'hillshade-shadow-color', '#42583a'],
  ['hillshade', 'hillshade-highlight-color', 'rgba(255, 255, 255, 0.15)'],
];

/** Nasconde il resto e mostra nomi e strade; `restore` rimette com'era. */
export class MapFocus {
  private saved = new Map<string, 'visible' | 'none'>();
  private on = false;
  private paint = new Map<string, { layer: string; property: PaintProp; value: unknown }>();

  constructor(
    private readonly map: maplibregl.Map,
    private readonly show: readonly string[],
  ) {
    // Strati aggiunti o riaccesi mentre il meteo è aperto (aggiornamenti periodici, stile ricostruito).
    map.on('styledata', () => {
      if (this.on) this.apply();
    });
  }

  focus(): void {
    this.on = true;
    this.saved.clear();
    this.paint.clear();
    this.apply();
  }

  restore(): void {
    this.on = false;
    for (const [id, v] of this.saved) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', v);
    this.saved.clear();
    for (const { layer, property, value } of this.paint.values()) if (this.map.getLayer(layer)) this.map.setPaintProperty(layer, property, value as PaintValue);
    this.paint.clear();
  }

  /** Solo se diverso, altrimenti ogni modifica richiamerebbe se stessa con `styledata`. */
  private neutral(): void {
    for (const [layer, name, value] of NEUTRAL) {
      if (!this.map.getLayer(layer)) continue;
      const property = name as PaintProp;
      const now: unknown = this.map.getPaintProperty(layer, property);
      if (now === value) continue;
      this.paint.set(`${layer}|${name}`, { layer, property, value: now });
      this.map.setPaintProperty(layer, property, value);
    }
  }

  private apply(): void {
    this.neutral();
    for (const l of this.map.getStyle()?.layers ?? []) {
      const want = HIDE.test(l.id) ? 'none' : this.show.includes(l.id) ? 'visible' : null;
      if (!want) continue;
      const now = (this.map.getLayoutProperty(l.id, 'visibility') as 'visible' | 'none' | undefined) ?? 'visible';
      if (now === want) continue;
      if (!this.saved.has(l.id)) this.saved.set(l.id, now);
      this.map.setLayoutProperty(l.id, 'visibility', want);
    }
  }
}
