const s = (path: string): string =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const ICON = {
  plus: s('<path d="M12 5v14M5 12h14"/>'),
  minus: s('<path d="M5 12h14"/>'),
  layers: s('<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>'),
  close: s('<path d="M6 6l12 12M18 6 6 18"/>'),
  chevron: s('<path d="m6 9 6 6 6-6"/>'),
  search: s('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>'),
  locate: s('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  /** Edifici e alberi in rilievo. */
  tree: s('<path d="M12 3 6.5 11H9l-4 6.5h14L15 11h2.5z"/><path d="M12 17.5V21"/>'),
  /** Strade e sentieri. */
  hike: s('<circle cx="12.5" cy="4.3" r="1.8"/><path d="m11.8 8-2.3 5 3 2.6.9 5.4M9.5 13l-2 8M11.8 8l3.2 3 2.3-.8M17.8 9.5l1.2 11.5"/>'),
  bike: s('<circle cx="6" cy="16.5" r="3.5"/><circle cx="18" cy="16.5" r="3.5"/><path d="m6 16.5 3.5-7h7L18 16.5M9.5 9.5l3.5 7H6M15.5 6.5h2l-1 3"/>'),
  download: s('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>'),
  trail: s('<path d="M5 21c2-4 6-5 6-9s-4-5-2-9"/><path d="M15 21c-1-3 1-5 3-7s1-5-1-7" stroke-dasharray="2 2.2"/>'),
  /** Nomi di cime e paesi. */
  label: s('<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="7.8" cy="8.8" r="1.3"/>'),
  /** Curve di livello. */
  contours: s('<path d="M3 17c2.5-6 6-9 10-9 3.5 0 6.5 3 8 7"/><path d="M7.5 17c1.5-3.5 3.5-5 5.5-5s3.5 1.5 4.5 4"/><path d="M11.5 17c.5-1 1-1.5 1.8-1.5.6 0 1.2.5 1.6 1.5"/>'),
  /** Ombreggiatura del rilievo. */
  /** Alta qualità (scarica più dati). */
  quality: s('<path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L10 9z"/><path d="M19 3v3M17.5 4.5h3"/>'),
  hillshade: s('<path d="M2.5 19.5 9 8l4 6.5 2.5-3.5 6 8.5z"/><path d="M9 8l1.5 11.5M15.5 11 16 19.5" stroke-width="1.2"/>'),
  gauge: s('<path d="M12 14l4-4"/><path d="M3.5 18a9 9 0 1 1 17 0"/>'),
  /** Ago della bussola: punta nord colorata dal CSS. */
  compass:
    '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="18" class="ring"/>' +
    '<path d="M20 5 25 20H15z" class="north"/><path d="M20 35 15 20h10z" class="south"/>' +
    '<text x="20" y="14.5" text-anchor="middle" class="n">N</text></svg>',
};
