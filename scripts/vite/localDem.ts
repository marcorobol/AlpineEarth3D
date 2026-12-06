import { createReadStream, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { Connect, Plugin } from 'vite';

/**
 * Serve le tessere DEM generate in locale (data/tiles, fuori da Git) sotto /local-dem,
 * sia con `vite` sia con `vite preview`. Solo file .png e .json dentro la cartella.
 */
export function localDem(dir = 'data/tiles', base = '/local-dem/'): Plugin {
  const root = resolve(dir);
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (!url.startsWith(base)) return next();
    const file = resolve(root, decodeURIComponent(url.slice(base.length)));
    const type = file.endsWith('.png') ? 'image/png' : file.endsWith('.json') ? 'application/json' : null;
    if (!type || !file.startsWith(root + sep)) {
      res.statusCode = 403;
      return res.end();
    }
    try {
      if (!statSync(file).isFile()) throw new Error('not a file');
    } catch {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-cache');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'local-dem',
    configureServer: (s) => void s.middlewares.use(handler),
    configurePreviewServer: (s) => void s.middlewares.use(handler),
  };
}
