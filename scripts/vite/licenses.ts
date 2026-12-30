/**
 * Licenze nella build. L'app MapLibre è distribuita in GPL-2.0 (vedi NOTICE.md), quindi:
 * - `geotiff` porta con sé due pacchetti Apache-2.0, incompatibili con la GPL-2.0: `lerc` (serve solo ai TIFF compressi
 *   LERC, che l'app non usa) e `web-worker` (serve solo fuori dal browser). Si sostituiscono con moduli nostri;
 * - `licenses.txt` accompagna il sito con la GPL e gli avvisi di copyright delle librerie (MIT, BSD, OFL, Apache).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const STUBS: Record<string, string> = {
  lerc: "export default { decode() { throw new Error('TIFF compressi LERC non supportati'); } };",
  'web-worker': 'export default globalThis.Worker;',
};
/** Pacchetti che non finiscono nel sito (percorsi di package-lock.json). */
const NOT_SHIPPED = new Set(['node_modules/lerc', 'node_modules/web-worker']);
const PREFIX = '\0ae3d-stub:';

/** Il worker già impacchettato di `geotiff` (con `lerc` dentro): non si usa, vedi src/dem/tiffWorker.ts. */
const PACKED_WORKER = /\/node_modules\/geotiff\/dist-module\/worker\/create\.js$/;

/** Sostituisce i due pacchetti solo dove li chiede `geotiff`: Cesium (pagina non GPL) tiene il suo `lerc`. */
export function geotiffStubs(): Plugin {
  return {
    name: 'ae3d-geotiff-stubs',
    enforce: 'pre',
    resolveId(source, importer) {
      return source in STUBS && importer?.includes('/node_modules/geotiff/') ? PREFIX + source : null;
    },
    load(id) {
      if (PACKED_WORKER.test(id)) return "export default function create() { throw new Error('Pool senza createWorker'); }";
      return id.startsWith(PREFIX) ? STUBS[id.slice(PREFIX.length)] : null;
    },
  };
}

interface Pkg {
  name: string;
  version: string;
  license?: string;
  author?: string | { name?: string };
}

/** Testo di `licenses.txt`: avvertenza, GPL-2.0 e un blocco per ogni dipendenza di produzione. */
export function licenseText(root: string, repo: string): string {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, { dev?: boolean; license?: string }> };
  const blocks: string[] = [];
  for (const [path, info] of Object.entries(lock.packages)) {
    const dir = join(root, path);
    if (!path || info.dev || NOT_SHIPPED.has(path) || !existsSync(join(dir, 'package.json'))) continue;
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Pkg;
    const files = readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).sort();
    const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
    // weather-map-layer non dichiara la licenza in package.json: il suo file LICENSE è la GPL-2.0.
    const license = pkg.license ?? info.license ?? (pkg.name === '@openmeteo/weather-map-layer' ? 'GPL-2.0' : 'vedi testo');
    blocks.push([`${'='.repeat(72)}\n${pkg.name} ${pkg.version} — ${license}${author ? ` — ${author}` : ''}`, ...files.map((f) => readFileSync(join(dir, f), 'utf8').trim())].join('\n\n'));
  }
  return [
    'Alpine Earth 3D — licenze',
    `Il codice del progetto è GPL-2.0-or-later (Copyright (C) 2026 Marco Robol). L'app MapLibre compilata, che include le librerie meteo di Open-Meteo, vale come GPL-2.0.\nSorgente completo: ${repo || 'il repository del progetto'}`,
    `${'='.repeat(72)}\nGNU General Public License, versione 2`,
    readFileSync(join(root, 'licenses/GPL-2.0.txt'), 'utf8').trim(),
    ...blocks,
  ].join('\n\n');
}

export function licenses(repo: string, root = process.cwd()): Plugin {
  return {
    name: 'ae3d-licenses',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: licenseText(root, repo) });
    },
  };
}
