import type { DemSimulation } from '../dem/simulate';
import { h } from './dom';

/** Passi proposti dal cursore (0 = dato originale): 1,7 m è il passo della regione DSM, 3,3 m un livello sotto. */
export const SIM_STEPS = [0, 1, 1.7, 3.3, 5, 10] as const;

const stepLabel = (m: number): string => (m ? `passo ${m.toLocaleString('it-IT')} m` : 'dato originale');

/**
 * Sezione "Simulazione del terreno" del pannello Livelli, solo nel server di sviluppo ("developer mode"): passo più grossolano e quote arrotondate a 10 cm, applicati
 * dal vivo al terreno ad alta definizione. Solo per la sessione (non salvata): serve a confrontare a occhio.
 */
export class DemSimPanel {
  readonly root: HTMLElement;
  private sim: DemSimulation = { stepM: 0, roundM: 0 };

  constructor(private readonly onChange: (sim: DemSimulation) => void) {
    const value = h('output', { class: 'demsim-value' }, [stepLabel(0)]);
    const range = h('input', { type: 'range', min: 0, max: SIM_STEPS.length - 1, step: 1, value: 0, 'aria-label': 'Passo simulato del terreno' });
    range.addEventListener('input', () => (value.textContent = stepLabel(SIM_STEPS[Number(range.value)])));
    // Al rilascio: ogni cambio ricostruisce le tessere del terreno.
    range.addEventListener('change', () => this.set({ ...this.sim, stepM: SIM_STEPS[Number(range.value)] }));
    const round = h('input', { type: 'checkbox', role: 'switch' });
    round.addEventListener('change', () => this.set({ ...this.sim, roundM: round.checked ? 0.1 : 0 }));
    this.root = h('div', { class: 'demsim' }, [
      h('h2', {}, ['Simulazione del terreno ', h('span', { class: 'devmode' }, ['developer mode'])]),
      h('p', { class: 'offline-text' }, [
        'Solo con il terreno ad alta definizione e per questa sessione: media il dato a un passo più grossolano e arrotonda le quote, per vedere che cosa si perderebbe. Il passo vale solo dove il dato è più fine e la tessera abbastanza dettagliata.',
      ]),
      h('label', { class: 'demsim-step' }, [h('span', {}, ['Passo']), value, range]),
      h('label', { class: 'switch' }, [h('span', {}, ['Quote arrotondate a 10 cm']), round]),
    ]);
  }

  private set(sim: DemSimulation): void {
    if (sim.stepM === this.sim.stepM && sim.roundM === this.sim.roundM) return;
    this.sim = sim;
    this.onChange(sim);
  }
}

/** Nota per la barra informazioni ('' senza simulazione). */
export const simulationNote = (sim: DemSimulation): string =>
  [sim.stepM ? `simulato a ${sim.stepM.toLocaleString('it-IT')} m` : '', sim.roundM ? 'quote a 10 cm' : ''].filter(Boolean).join(', ');
