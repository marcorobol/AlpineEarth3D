import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

/** File di `public/` (manifest, icone) da salvare anche loro per l'uso offline. */
function publicFiles(dir: string, root = dir): string[] {
  let out: string[] = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const n of names) {
    const p = join(dir, n);
    out = statSync(p).isDirectory() ? out.concat(publicFiles(p, root)) : out.concat(relative(root, p).split('\\').join('/'));
  }
  return out;
}

/**
 * Solo build: compila src/sw/sw.ts in `sw.js` (alla radice del sito, così il suo ambito è tutta l'app)
 * e scrive `precache.json` con la versione e i file da salvare all'installazione. Il prototipo
 * Cesium (cesium.html, assets/cesium-* e la cartella cesium/, decine di MB) resta fuori.
 */
export function serviceWorker(build: { version: string; commit: string }): Plugin {
  let isBuild = false;
  let publicDir = 'public';
  return {
    name: 'service-worker',
    // Dopo il plugin HTML di Vite: le pagine sono già nel bundle e i JS vuoti delle pagine già tolti.
    enforce: 'post',
    configResolved(c) {
      isBuild = c.command === 'build';
      publicDir = c.publicDir;
    },
    buildStart() {
      if (!isBuild) return;
      this.emitFile({ type: 'chunk', id: 'src/sw/sw.ts', fileName: 'sw.js' });
    },
    generateBundle(_opts, bundle) {
      const sw = bundle['sw.js'];
      if (sw?.type === 'chunk' && sw.imports.length) {
        this.error(`sw.js deve essere un unico script, ma importa: ${sw.imports.join(', ')}`);
      }
      const files = Object.keys(bundle)
        .filter((f) => f !== 'sw.js' && f !== 'cesium.html' && !f.startsWith('assets/cesium') && !f.endsWith('.map'))
        .concat(publicFiles(publicDir))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) {
        const o = bundle[f];
        hash.update(f);
        if (o) hash.update(o.type === 'chunk' ? o.code : typeof o.source === 'string' ? o.source : Buffer.from(o.source));
      }
      if (sw?.type === 'chunk') hash.update(sw.code);
      const digest = hash.digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'precache.json',
        source: JSON.stringify({ version: digest, files: ['', ...files] }),
      });
      // Il browser scarica la nuova versione solo se sw.js cambia, byte per byte: ci si scrive l'impronta della build.
      // Senza, con sw.ts invariato la copia offline restava quella della prima installazione.
      if (sw?.type === 'chunk') sw.code += `\n/* build ${digest} */\n`;
      // Letto dalla pagina aperta per avvisare (src/offline/update.ts): fuori da precache.json, va sempre in rete.
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) });
    },
  };
}
