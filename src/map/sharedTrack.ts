import * as maplibregl from 'maplibre-gl';
import { closeOnOtherCard, openBottomCard, type OpenCard } from '../ui/bottomCard';
import { h } from '../ui/dom';
import { SELECTED_COLOR } from '../ui/skitourCard';
import { distanceKm } from './locality';
import { addRouteProfile, clearRouteProfile } from '../profile/panel';
import { dimTracks } from './dimTracks';

const SOURCE = 'shared-track';
const LAYERS = ['shared-track-casing', 'shared-track-line'] as const;

/** Traccia arrivata con un link: evidenziata finché la sua scheda resta aperta. Non si salva in questo browser. */
export class SharedTrack {
  private card: OpenCard | null = null;
  track: [number, number][] | null = null;
  name = '';

  constructor(
    private readonly map: maplibregl.Map,
    private readonly beforeLayer: () => string | undefined,
    private readonly onShare: () => void,
  ) {
    closeOnOtherCard(this, () => this.card?.close());
    map.on('style.load', () => this.draw());
  }

  show(track: [number, number][], name = 'Traccia condivisa'): void {
    this.track = track;
    this.name = name;
    const km = track.slice(1).reduce((s, p, i) => s + distanceKm(track[i][0], track[i][1], p[0], p[1]), 0);
    const content = h('div', { class: 'strava-pop' }, [
      h('strong', {}, [name]),
      h('div', {}, [`Traccia condivisa · circa ${km.toLocaleString('it-IT', { maximumFractionDigits: 1 })} km`]),
      h('button', { type: 'button', class: 'card-share', onclick: this.onShare }, ['Condividi questa traccia']),
    ]);
    this.card = openBottomCard(this.map, content, 'Traccia condivisa', this, () => {
      this.card = null;
      this.clear();
    });
    addRouteProfile(content, async () => [track], content.querySelector('.card-share'));
    if (this.map.isStyleLoaded()) this.draw();
    else void this.map.once('idle', () => this.draw());
  }

  private draw(): void {
    if (!this.track || this.map.getSource(SOURCE)) return;
    this.map.addSource(SOURCE, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: this.track } } });
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const before = this.beforeLayer();
    this.map.addLayer({ id: LAYERS[0], type: 'line', source: SOURCE, layout, paint: { 'line-color': '#1b1b1b', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 6, 15, 12] } }, before);
    this.map.addLayer({ id: LAYERS[1], type: 'line', source: SOURCE, layout, paint: { 'line-color': SELECTED_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 7.5] } }, before);
    dimTracks(this.map, this, true);
  }

  private clear(): void {
    this.track = null;
    dimTracks(this.map, this, false);
    clearRouteProfile();
    for (const id of LAYERS) if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(SOURCE)) this.map.removeSource(SOURCE);
  }
}
