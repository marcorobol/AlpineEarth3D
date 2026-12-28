/**
 * Itinerari di scialpinismo dei club alpini e di swisstopo, dal repository pubblico di Skitourenguru
 * (https://github.com/skitourenguru/Routes): solo le zone con licenza che permette di ripubblicarli. L'Italia (Trentino
 * compreso) ha una licenza privata e non si usa. Archivio generato da scripts/build-club-ski-tiles.ts.
 */
export const CLUB_SKI_ARCHIVE = 'club-ski';

export interface ClubZone {
  label: string;
  /** Titolare come chiede di essere citato. */
  credit: string;
  license: string;
  licenseUrl: string;
}

const CC_BY_ND = 'https://creativecommons.org/licenses/by-nd/4.0/deed.it';

export const CLUB_ZONES: Record<'at' | 'ch' | 'fr', ClubZone> = {
  at: { label: 'Austria, Alto Adige, Baviera', credit: '© ÖAV, DAV, AVS – Ski Touring Routes for Austria, Germany and South Tyrol', license: 'CC BY-ND 4.0', licenseUrl: CC_BY_ND },
  ch: { label: 'Svizzera', credit: '© swisstopo, in collaborazione con il Club Alpino Svizzero', license: 'dati aperti swisstopo', licenseUrl: 'https://www.swisstopo.admin.ch/it/condizioni-di-utilizzo-geodati-e-geoservizi-gratuiti' },
  fr: { label: 'Francia', credit: 'Petzl Foundation in collaborazione con Skitourenguru GmbH', license: 'CC BY-ND 4.0', licenseUrl: CC_BY_ND },
};

export const CLUB_REPO_URL = 'https://github.com/skitourenguru/Routes';
