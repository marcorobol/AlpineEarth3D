import { civilMinutes, civilToDate, inUserZone, sunPosition, sunTimes, timeZoneAt, todayCivil, zoneLabel } from '../lib/sun';

/**
 * Giorno, ora civile e luogo del simulatore del sole nella vista Cesium (stessa logica della vista MapLibre, che ha le
 * proprie variabili in `main.ts`): l'ora è quella del luogo guardato, e il luogo cambia solo se la vista si sposta di
 * oltre ~0,3°, per non far muovere le ombre a ogni piccolo spostamento.
 */
export class SunClock {
  day = todayCivil();
  minutes = civilMinutes(new Date());
  at: [number, number] = [11.1, 46.1];
  zone = timeZoneAt(46.1, 11.1);
  /** Data o ora scelte dall'utente: da allora non si riportano più all'«adesso» del luogo. */
  touched = false;
  private placed = false;

  /** Aggiorna il luogo; restituisce true se è cambiato (alba e tramonto vanno ricalcolati). */
  place(lng: number, lat: number): boolean {
    if (this.placed && Math.abs(lng - this.at[0]) <= 0.3 && Math.abs(lat - this.at[1]) <= 0.3) return false;
    this.placed = true;
    this.at = [lng, lat];
    const zone = timeZoneAt(lat, lng);
    if (zone !== this.zone || !this.touched) {
      this.zone = zone;
      if (!this.touched) {
        const now = new Date();
        this.day = todayCivil(now, zone);
        this.minutes = civilMinutes(now, zone);
      }
    }
    return true;
  }

  get date(): Date {
    return civilToDate(this.day, this.minutes, this.zone);
  }

  position(): { azimuth: number; altitude: number } {
    return sunPosition(this.date, this.at[1], this.at[0]);
  }

  times(): ReturnType<typeof sunTimes> {
    return sunTimes(this.day, this.at[1], this.at[0], this.zone);
  }

  /** «Ora locale: Los Angeles (UTC−8) · da te 21:55 (Italia (UTC+1))». */
  zoneLine(): string {
    const at = this.date;
    const mine = inUserZone(at, this.zone);
    const shift = mine && mine.dayShift ? (mine.dayShift > 0 ? ' (giorno dopo)' : ' (giorno prima)') : '';
    return `Ora locale: ${zoneLabel(this.zone, at)}${mine ? ` · da te ${mine.text}${shift} (${mine.label})` : ''}`;
  }
}
