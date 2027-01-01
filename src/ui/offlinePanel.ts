import { Capacitor } from '@capacitor/core';
import { installButton } from '../offline/install';
import type { DownloadPlan, DownloadProgress } from '../offline/download';
import { clearTiles, fmtBytes, offlineSupport, requestPersist, storageInfo } from '../offline/offline';
import { MAX_DOWNLOAD_TILES } from '../offline/tiles';
import { clearZones, deleteZone, listZones, recordCacheKeys, saveZone, type SavedZone } from '../offline/zones';
import { confirmDialog } from './confirmDialog';
import { h } from './dom';

/** Collegamento con la mappa per "Scarica questa zona" (fornito da main.ts). */
export interface ZoneDownloader {
  /** Livelli di dettaglio proponibili, con quello predefinito. */
  zoomChoices(): { z: number; label: string; selected: boolean }[];
  plan(mapZoom: number): Promise<DownloadPlan>;
  /** Anteprima in miniatura della vista (JPEG in data URL), null se non riesce. */
  preview(): Promise<string | null>;
  /** Nome del luogo guardato (vuoto se non noto). */
  placeName(): string;
  run(plan: DownloadPlan, signal: AbortSignal, onProgress: (p: DownloadProgress) => void): Promise<DownloadProgress>;
}

const num = (n: number) => n.toLocaleString('it-IT');

/** Sezione "Uso offline" del pannello Livelli: stato, spazio usato, dati persistenti, svuota. */
export class OfflinePanel {
  readonly root: HTMLElement;
  private readonly status: HTMLElement;
  private readonly usage: HTMLElement;
  private readonly persistBtn: HTMLButtonElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly zoomSel: HTMLSelectElement;
  private readonly dlText: HTMLElement;
  private readonly dlBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly progress: HTMLProgressElement;
  private readonly previewImg: HTMLImageElement;
  private readonly zonesBox: HTMLElement;
  private plan?: DownloadPlan;
  private previewUrl: string | null = null;
  private abort?: AbortController;
  private clearing = false;

  constructor(
    private readonly downloader?: ZoneDownloader,
    /** Porta la mappa su un'area salvata (e ne ridisegna il percorso). */
    private readonly onShow?: (zone: SavedZone) => void,
  ) {
    const support = offlineSupport();
    this.status = h('p', { class: 'offline-text' }, [
      support === 'attivo'
        ? `I luoghi già visti restano consultabili senza rete (immagini, terreno e nomi salvati ${Capacitor.isNativePlatform() ? 'sul telefono' : 'nel browser'} per 30 giorni).`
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
    // Nell'app i dati sono suoi: non serve chiedere al browser di tenerli.
    this.persistBtn.hidden = Capacitor.isNativePlatform();
    const actions = h('div', { class: 'offline-actions' }, [this.persistBtn, this.clearBtn]);
    actions.hidden = support !== 'attivo';

    this.zoomSel = h('select', { id: 'offline-zoom', onchange: () => this.resetPlan() });
    this.dlText = h('p', { class: 'offline-text' });
    this.previewImg = h('img', { class: 'offline-preview', alt: 'Anteprima della zona inquadrata', hidden: true });
    this.zonesBox = h('div', { class: 'offline-saved', hidden: true });
    this.progress = h('progress', { class: 'offline-progress', max: 1, value: 0, hidden: true });
    const calcBtn = h('button', { type: 'button', class: 'sheet-btn' }, ['Calcola']);
    calcBtn.addEventListener('click', () => void this.estimate());
    this.dlBtn = h('button', { type: 'button', class: 'sheet-btn', hidden: true }, ['Scarica']);
    this.dlBtn.addEventListener('click', () => void this.download());
    this.cancelBtn = h('button', { type: 'button', class: 'sheet-btn', hidden: true }, ['Annulla']);
    this.cancelBtn.addEventListener('click', () => this.abort?.abort());
    const zone = h('div', { class: 'offline-zone', hidden: support !== 'attivo' || !downloader }, [
      h('h3', {}, ['Scarica questa zona']),
      h('p', { class: 'offline-text' }, [
        'Salva l’area attorno alla vista con le fotografie, il terreno e i nomi attivi, fino al dettaglio scelto. Esclusi Satellite live e Stagioni (Sentinel-2, quota Copernicus) ed Esri (il contratto non ammette copie).',
      ]),
      h('label', { for: 'offline-zoom', class: 'offline-text' }, ['Dettaglio fino a']),
      this.zoomSel,
      h('div', { class: 'offline-actions' }, [calcBtn, this.dlBtn, this.cancelBtn]),
      this.previewImg,
      this.progress,
      this.dlText,
    ]);
    this.root = h('div', { class: 'offline' }, [h('h2', {}, ['Uso offline']), this.status, this.usage, installButton(), actions, zone, this.zonesBox]);
  }

  /** La vista è cambiata: la stima precedente non vale più (salvo download in corso). */
  viewChanged(): void {
    if (!this.abort) this.resetPlan();
  }

  private resetPlan(): void {
    if (this.abort) return;
    this.plan = undefined;
    this.dlBtn.hidden = true;
    this.dlText.textContent = '';
    this.previewUrl = null;
    this.previewImg.hidden = true;
  }

  private fillZooms(): void {
    if (!this.downloader || this.abort) return;
    const keep = this.zoomSel.value;
    const choices = this.downloader.zoomChoices();
    this.zoomSel.replaceChildren(
      ...choices.map((c) => h('option', { value: String(c.z), selected: keep ? String(c.z) === keep : c.selected }, [c.label])),
    );
    if (keep && !choices.some((c) => String(c.z) === keep)) this.zoomSel.value = String(choices.find((c) => c.selected)?.z ?? '');
  }

  private async estimate(): Promise<void> {
    if (!this.downloader || this.abort) return;
    this.dlText.textContent = 'Calcolo…';
    const [plan, preview] = await Promise.all([this.downloader.plan(Number(this.zoomSel.value)), this.downloader.preview().catch(() => null)]);
    this.plan = plan;
    this.previewUrl = preview;
    if (preview) this.previewImg.src = preview;
    this.previewImg.hidden = !preview;
    const parts = plan.sources.map((s) => `${s.label} ${num(s.count)}` + (s.limitedTo !== undefined ? ` (fino a z${s.limitedTo}, limite del servizio)` : '')).join(', ');
    const tooMany = plan.total > MAX_DOWNLOAD_TILES;
    this.dlText.textContent =
      `${num(plan.total)} tessere, circa ${fmtBytes(plan.estimatedBytes)} (stima). ${parts}.` +
      (tooMany ? ` Troppe per un solo download (massimo ${num(MAX_DOWNLOAD_TILES)}): scegli meno dettaglio o avvicinati.` : '');
    this.dlBtn.hidden = tooMany || plan.total === 0;
  }

  private async download(): Promise<void> {
    const plan = this.plan;
    if (!this.downloader || !plan || this.abort) return;
    this.abort = new AbortController();
    this.dlBtn.hidden = true;
    this.cancelBtn.hidden = false;
    this.zoomSel.disabled = true;
    this.progress.hidden = false;
    this.progress.max = plan.total;
    this.progress.value = 0;
    // Senza archiviazione persistente il browser potrebbe liberare lo spazio proprio quando serve.
    void requestPersist();
    const show = (p: DownloadProgress) => {
      this.progress.value = p.done;
      this.dlText.textContent = `${num(p.done)} di ${num(p.total)} tessere, ${fmtBytes(p.bytes)}` + (p.failed ? `, ${num(p.failed)} non disponibili` : '') + '…';
    };
    const signal = this.abort.signal;
    let res: DownloadProgress | undefined;
    const recorder = recordCacheKeys();
    const detail = this.zoomSel.selectedOptions[0]?.textContent ?? '';
    try {
      res = await this.downloader.run(plan, signal, show);
    } finally {
      const keys = recorder.stop();
      const aborted = signal.aborted;
      if (res && res.done - res.failed > 0) {
        const name = this.downloader.placeName() || 'Area senza nome';
        const zone: SavedZone = { id: `z${Date.now()}`, name, savedAt: Date.now(), box: plan.box, detail, tiles: res.done - res.failed, bytes: res.bytes, thumb: this.previewUrl, partial: aborted };
        await saveZone(zone, keys).catch(() => undefined);
      }
      this.abort = undefined;
      this.cancelBtn.hidden = true;
      this.zoomSel.disabled = false;
      this.progress.hidden = true;
      this.plan = undefined;
      this.dlText.textContent = res
        ? `${aborted ? 'Interrotto' : 'Fatto'}: ${num(res.done - res.failed)} tessere salvate, ${fmtBytes(res.bytes)}` +
          (res.failed ? `; ${num(res.failed)} non disponibili (fuori copertura o errore del servizio)` : '') +
          '. Restano 30 giorni, poi si aggiornano quando c’è rete.'
        : 'Download non riuscito.';
      await this.refresh();
    }
  }

  async refresh(prefix = ''): Promise<void> {
    this.fillZooms();
    void this.renderZones();
    const info = await storageInfo();
    if (!info) {
      this.usage.textContent = prefix;
      return;
    }
    const app = Capacitor.isNativePlatform();
    this.usage.textContent =
      prefix +
      `Spazio usato da ${app ? 'questa app' : 'questo sito'}: ${fmtBytes(info.usageB)}` +
      (info.quotaB ? ` (${app ? 'il telefono' : 'il browser'} ne concede fino a ${fmtBytes(info.quotaB)})` : '') +
      (info.persisted ? '. Dati protetti dalla pulizia automatica.' : '.');
    this.persistBtn.hidden = info.persisted || app;
  }

  private async persist(): Promise<void> {
    const ok = await requestPersist();
    if (!ok) this.usage.textContent = 'Il browser non ha concesso la protezione dei dati (succede se il sito è poco usato o non è installato).';
    else await this.refresh();
  }

  /**
   * Svuota le tessere e le aree salvate. Il browser libera lo spazio in modo asincrono e il «spazio usato» si aggiorna
   * dopo qualche secondo (misurato in Chromium con 9 MB: la stima è restata 9 MB per ~5 s e poi è scesa a 3 MB; con
   * qualche GB ci vuole di più): per questo si dà subito un riscontro e si rilegge la stima finché cambia.
   */
  private async clear(): Promise<void> {
    if (this.clearing) return;
    const ok = await confirmDialog({
      title: 'Svuotare le tessere salvate?',
      body: [
        'Verranno eliminate tutte le tessere salvate nel browser (immagini, terreno e nomi già visti) e anche le singole aree scaricate per l’uso offline.',
        'Le attività importate (file GPX, FIT, TCX, archivio di Strava) non vengono toccate.',
        'Quello che ti serve si riscarica quando c’è rete.',
      ],
      confirm: 'Svuota',
    });
    if (!ok) return;
    this.clearing = true;
    this.clearBtn.disabled = true;
    const label = this.clearBtn.textContent;
    this.clearBtn.textContent = 'Svuoto…';
    try {
      const before = (await storageInfo())?.usageB ?? 0;
      const removed = await clearTiles().catch(() => 0);
      await clearZones().catch(() => undefined);
      const done = `Svuotato: ${num(removed)} tessere rimosse. `;
      await this.refresh(done);
      for (const waitMs of removed > 0 ? [2000, 3000, 5000, 10000, 20000, 30000] : []) {
        const now = (await storageInfo())?.usageB ?? 0;
        if (now < before) break;
        this.usage.textContent = `${done}Il browser aggiorna lo spazio usato con qualche secondo di ritardo…`;
        await new Promise((r) => setTimeout(r, waitMs));
      }
      await this.refresh(done);
    } finally {
      this.clearBtn.disabled = false;
      this.clearBtn.textContent = label;
      this.clearing = false;
    }
  }

  /** Elenco delle aree salvate, ognuna con anteprima, peso e «Elimina». */
  private async renderZones(): Promise<void> {
    const zones = await listZones().catch(() => [] as SavedZone[]);
    this.zonesBox.hidden = !zones.length;
    this.zonesBox.replaceChildren(
      ...(zones.length
        ? [
            h('h3', {}, ['Aree salvate']),
            ...zones.map((z) => {
              const del = h('button', { type: 'button', class: 'sheet-btn', 'aria-label': `Elimina l’area ${z.name}` }, ['Elimina']);
              const row = h('div', { class: 'saved-zone' }, [
                z.thumb ? h('img', { class: 'saved-thumb', src: z.thumb, alt: '' }) : h('span', { class: 'saved-thumb' }),
                h('div', { class: 'saved-info' }, [
                  h('strong', {}, [z.partial ? `${z.name} (interrotta)` : z.name]),
                  h('span', {}, [`${new Date(z.savedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtBytes(z.bytes)} · ${num(z.tiles)} tessere`]),
                  h('span', {}, [z.detail]),
                ]),
                h('div', { class: 'saved-actions' }, [
                  this.onShow ? h('button', { type: 'button', class: 'sheet-btn', 'aria-label': `Mostra l’area ${z.name}`, onclick: () => this.onShow?.(z) }, ['Mostra']) : null,
                  del,
                ]),
              ]);
              del.addEventListener('click', () => void this.removeZone(z, row));
              return row;
            }),
          ]
        : []),
    );
  }

  private async removeZone(z: SavedZone, row: HTMLElement): Promise<void> {
    row.classList.add('busy');
    const r = await deleteZone(z.id).catch(() => null);
    this.dlText.textContent = r
      ? `Area «${z.name}» eliminata: ${num(r.removed)} tessere tolte` + (r.shared ? `, ${num(r.shared)} restano perché servono ad altre aree salvate` : '') + '.'
      : 'Eliminazione non riuscita.';
    await this.refresh();
  }
}
