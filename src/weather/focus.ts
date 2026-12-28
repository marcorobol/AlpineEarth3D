import type * as maplibregl from 'maplibre-gl';

/** Strati nascosti con il meteo aperto: restano foto o cartina, rilievo, nomi e strade. */
const HIDE = /^(trail-|road-track|osm-|c2c|skitour|ridge-osm|slope$|shadow$|topo-rock|contour|avalanche|snow-|mytracks|strava|route-selected|route-critical|shared-track|outing)/;

/** Nasconde il resto e mostra nomi e strade; `restore` rimette com'era. */
export class MapFocus {
  private saved = new Map<string, 'visible' | 'none'>();
  private on = false;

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
    this.apply();
  }

  restore(): void {
    this.on = false;
    for (const [id, v] of this.saved) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', v);
    this.saved.clear();
  }

  private apply(): void {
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
