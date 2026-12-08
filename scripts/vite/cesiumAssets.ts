import { cpSync, createReadStream, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve, sep } from 'node:path';
import type { Connect, Plugin, ResolvedConfig } from 'vite';

const DIRS = ['Workers', 'Assets', 'ThirdParty', 'Widgets'];
const MIME: Record<string, string> = {
  '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary', '.xml': 'application/xml', '.woff': 'font/woff',
};

/**
 * File statici di CesiumJS (worker, texture del cielo, CSS) sotto /cesium/ in dev/preview
 * e copiati in dist/cesium alla build. Nessun accesso a Cesium ion.
 */
export function cesiumAssets(base = '/cesium/'): Plugin {
  // Risolto come un import (non da ./node_modules): nei worktree git il pacchetto può stare nel
  // node_modules della cartella superiore.
  const root = join(dirname(createRequire(import.meta.url).resolve('cesium/package.json')), 'Build', 'Cesium');
  let config: ResolvedConfig;
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (!url.startsWith(base)) return next();
    const file = resolve(root, decodeURIComponent(url.slice(base.length)));
    if (!file.startsWith(root + sep) || !DIRS.some((d) => file.startsWith(join(root, d) + sep))) return next();
    try {
      if (!statSync(file).isFile()) return next();
    } catch {
      return next();
    }
    res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'cesium-assets',
    configResolved: (c) => void (config = c),
    configureServer: (s) => void s.middlewares.use(handler),
    configurePreviewServer: (s) => void s.middlewares.use(handler),
    closeBundle() {
      if (config.command !== 'build') return;
      for (const d of DIRS) cpSync(join(root, d), join(resolve(config.build.outDir), base.replace(/\//g, ''), d), { recursive: true });
    },
  };
}
