import { describe, expect, it } from 'vitest';
import { pointModelNote } from '../src/weather/openMeteo';

describe('nota sul modello della previsione oraria', () => {
  it('nomina ICON solo in Trentino-Alto Adige', () => {
    expect(pointModelNote(46.07, 11.12)).toContain('ICON-D2');
    expect(pointModelNote(69.6, 20.2)).not.toContain('ICON');
    expect(pointModelNote(69.6, 20.2)).toContain('non quello della mappa');
  });
});
