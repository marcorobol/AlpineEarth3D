import { BOOT_ICON_PATHS, SKI_ICON_PATHS, SKI_STROKE_WIDTH } from '../map/routeIcons';

const s = (path: string): string =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const ICON = {
  /** "Migliore per zona": stella. */
  best: s('<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="currentColor"/>'),
  /** "Stagioni": calendario. */
  seasons: s('<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
  /** "Satellite live": punto con onde di trasmissione. */
  live: s('<circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6"/><path d="M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4"/>'),
  /** Menu (attività, offline, avanzate): tre linee. */
  menu: s('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  layers: s('<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>'),
  trash: s('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  close: s('<path d="M6 6l12 12M18 6 6 18"/>'),
  chevron: s('<path d="m6 9 6 6 6-6"/>'),
  search: s('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>'),
  /** Condividi: tre nodi collegati. */
  app: s('<path d="M3 19l6-10 3.5 5.5L15 11l6 8z"/>'),
  recording: s('<circle cx="12" cy="12" r="9"/><circle class="rec-dot" cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>'),
  record: s('<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/>'),
  share: s('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>'),
  locate: s('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  /** Edifici e alberi in rilievo: una casa e un albero. */
  surface: s('<path d="M2.5 21V11.5L7.5 7l5 4.5V21"/><path d="M6 21v-4.5h3V21"/><path d="M17.5 7l-3.5 6h2l-3 4.5h9L19.5 13h2z"/><path d="M17.5 17.5V21M2 21h20"/>'),
  /** Alpinismo: scarpone (gambale con i lacci, punta e suola con il tassello). */
  alpine: s(BOOT_ICON_PATHS.map((d) => `<path d="${d}"${d.startsWith('M14.3') ? ' stroke-width="1.5"' : ''}/>`).join('')),
  /** Scialpinismo: uno sci verticale e uno inclinato, larghi. */
  ski: s(SKI_ICON_PATHS.map((d) => `<path d="${d}" stroke-width="${SKI_STROKE_WIDTH}"/>`).join('')),
  /**
   * Sentieri: omino di corsa a sinistra, bici a destra (pulsante a tre stati; il CSS evidenzia `.g-hiking` o
   * `.g-mtb` secondo `data-mode`).
   */
  trailBike:
    '<svg viewBox="0 0 40 24" width="34" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<g class="g-hiking"><circle cx="11" cy="3.3" r="2"/><path d="M10 6.6 8 13"/><path d="M8 13l3.6 1.8-1.2 5.2M8 13l-2.4 3.4-3.4.4"/><path d="M9.6 8.2 12.4 10l2.6-2.2M9.6 8.2 6.6 9.6 5 7.6"/></g>' +
    '<g class="g-mtb"><circle cx="24.5" cy="16" r="4"/><circle cx="35" cy="16" r="4"/><path d="M24.5 16 28 9.5h5.5L35 16M28 9.5l2.5 6.5 3-6.5M26.5 7.5h3"/></g></svg>',
  /** Sentieri e strade: palo segnavia con due frecce. */
  signpost: s('<path d="M12 2.5v19M9 21.5h6"/><path d="M12 4.5h6.5l2.5 2.5-2.5 2.5H12"/><path d="M12 12H5.5L3 14.5 5.5 17H12"/>'),
  /** Nomi di cime e paesi. */
  label: s('<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="7.8" cy="8.8" r="1.3"/>'),
  /**
   * Curve di livello: il quarto in basso a sinistra di una cima vista dall'alto (vetta fuori, in alto a destra), con
   * una valle che incide tutte e tre le linee. Anelli interi sembravano un bersaglio, archi lisci le onde radio.
   */
  contours: s(
    '<path d="M3.5 3.5c.2 3.4 1 5.8 2.6 7.6 1.2 1.3 2.6 1.6 3.2 2.6.7 1.1.3 2.6 1.6 3.6 1.8 1.4 5.4 2.2 9.6 2.7"/>' +
      '<path d="M9.5 3.5c.1 2.4.7 4 1.9 5.1.9.8 2 1 2.5 1.8.6.9.4 2.1 1.5 2.8 1.2.8 2.9 1.2 5.1 1.4"/>' +
      '<path d="M15.2 3.5c.1 1.5.5 2.5 1.4 3.2.8.6 1.7.6 2.2 1.3.4.5.6 1 1.7 1.2"/>',
  ),
  winter: s('<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.5 4.2 12 6.2l2.5-2M9.5 19.8l2.5-2 2.5 2M4.4 10.6l3-1.1-.5-3.2M19.6 13.4l-3 1.1.5 3.2M4.4 13.4l3 1.1-.5 3.2M19.6 10.6l-3-1.1.5-3.2"/>'),
  weather: s('<path d="M7 16a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 9.5h.5a3.25 3.25 0 0 1 0 6.5"/><path d="M8 19l-1 2M12.5 19l-1 2M17 19l-1 2"/>'),
  /**
   * Luce dell'ombreggiatura (pulsante a quattro stati; il CSS mostra il gruppo di `data-mode`): sole da sud,
   * torcia da nord-ovest, torcia dalla camera (dal basso), spenta (sole barrato).
   */
  light:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<g class="g-sun" transform="translate(3.4 0.2) scale(.72)" stroke-width="2.4"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g>' +
    '<g class="g-s" fill="currentColor" stroke="none" font-size="7.4" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle"><text x="12" y="22.4">S</text></g>' +
    '<g class="g-off"><path d="M3.5 3.5l17 17"/></g>' +
    '<g class="g-cam"><rect x="11.3" y="13.5" width="10.5" height="7.5" rx="1.4"/><circle cx="14.7" cy="16.3" r=".9"/><path d="m11.7 20.2 3.4-2.6 2.4 1.7 1.8-1.4 2.4 2.3"/>' +
    '<g transform="translate(-1.6 -1.6) scale(.64) rotate(135 12 12)" stroke-width="2.3"><path d="M10 21.5h4v-5h-4zM10 16.5 8.5 11h7L14 16.5z"/><path d="M12 8.5v-4M7 9 5.5 6.5M17 9l1.5-2.5"/></g></g>' +
    '<g class="g-nw"><g transform="translate(-1.6 -1.6) scale(.64) rotate(135 12 12)" stroke-width="2.3"><path d="M10 21.5h4v-5h-4zM10 16.5 8.5 11h7L14 16.5z"/><path d="M12 8.5v-4M7 9 5.5 6.5M17 9l1.5-2.5"/></g>' +
    '<g stroke-width="1.3"><path d="M17.5 13.4l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z"/><path d="M17.5 13.4l.9 2.5h-1.8z" fill="currentColor"/></g>' +
    '<g fill="currentColor" stroke="none" font-size="7.4" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle"><text x="17.5" y="12.4">N</text><text x="9.6" y="19.2">W</text></g></g></svg>',
  /** Vista: ortofoto (cornice con colline) o cartina topografica (carta piegata), secondo `data-mode`. */
  view:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<g class="g-photo"><rect x="3.5" y="5" width="17" height="14.5" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5.5-5.5 3.5 3.5 3-3 4 4"/></g>' +
    '<g class="g-relief"><path d="M3 6.5 9 4l6 2.5 6-2.5v13.5L15 20.5 9 18 3 20.5z"/><path d="M9 4v14M15 6.5v14"/></g></svg>',
  /** Riproduci / ferma (simulatore del sole). */
  play: s('<path d="M7 4.5 19 12 7 19.5z" fill="currentColor"/>'),
  pause: s('<path d="M8 5v14M16 5v14" stroke-width="3"/>'),
  /** Pendenze: piano inclinato con l'angolo alla base. */
  slope: s('<path d="M3.5 19.5 16.5 5.5l4 14z"/><path d="M9 19.5a5.5 5.5 0 0 0-1.7-3.9"/>'),
  gauge: s('<path d="M12 14l4-4"/><path d="M3.5 18a9 9 0 1 1 17 0"/>'),
  /** Ago della bussola: punta nord colorata dal CSS. */
  compass:
    '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="18" class="ring"/>' +
    '<path d="M20 5 25 20H15z" class="north"/><path d="M20 35 15 20h10z" class="south"/>' +
    '<text x="20" y="14.5" text-anchor="middle" class="n">N</text></svg>',
};
