import { clearTiles, fmtBytes, offlineSupport, requestPersist, storageInfo } from '../offline/offline';
import { h } from './dom';

/** Sezione "Uso offline" del pannello Livelli: stato, spazio usato, dati persistenti, svuota. */
export class OfflinePanel {
  readonly root: HTMLElement;
  private readonly status: HTMLElement;
  private readonly usage: HTMLElement;
  private readonly persistBtn: HTMLButtonElement;
  private readonly clearBtn: HTMLButtonElement;

  constructor() {
    const support = offlineSupport();
    this.status = h('p', { class: 'offline-text' }, [
      support === 'attivo'
        ? 'I luoghi già visti restano consultabili senza rete (immagini, terreno e nomi salvati nel browser per 30 giorni).'
        : support === 'sviluppo'
          ? 'Disattivato nel server di sviluppo: funziona nel sito pubblicato e con npm run preview.'
          : 'Questo browser non permette l’uso offline.',
    ]);
    this.usage = h('p', { class: 'offline-text offline-usage' });
    this.persistBtn = h('button', { type: 'button', class: 'sheet-btn' }, ['Non cancellare i dati salvati']);
    this.persistBtn.title = 'Chiede al browser di non liberare questo spazio quando il disco si riempie';
    this.persistBtn.addEventListener('click', () => void this.persist());
    this.clearBtn = h('button', { type: 'button', class: 'sheet-btn' }, ['Svuota le tessere salvate']);
    this.clearBtn.addEventListener('click', () => void this.clear());
    const actions = h('div', { class: 'offline-actions' }, [this.persistBtn, this.clearBtn]);
    actions.hidden = support !== 'attivo';
    this.root = h('div', { class: 'offline' }, [h('h2', {}, ['Uso offline']), this.status, this.usage, actions]);
  }

  async refresh(): Promise<void> {
    const info = await storageInfo();
    if (!info) {
      this.usage.textContent = '';
      return;
    }
    this.usage.textContent =
      `Spazio usato da questo sito: ${fmtBytes(info.usageB)}` +
      (info.quotaB ? ` (il browser ne concede fino a ${fmtBytes(info.quotaB)})` : '') +
      (info.persisted ? '. Dati protetti dalla pulizia automatica.' : '.');
    this.persistBtn.hidden = info.persisted;
  }

  private async persist(): Promise<void> {
    const ok = await requestPersist();
    if (!ok) this.usage.textContent = 'Il browser non ha concesso la protezione dei dati (succede se il sito è poco usato o non è installato).';
    else await this.refresh();
  }

  private async clear(): Promise<void> {
    await clearTiles();
    await this.refresh();
  }
}
