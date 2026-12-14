import { createReadStream, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { Connect, Plugin } from 'vite';

/**
 * Serve le tessere DEM generate in locale (data/tiles, fuori da Git) sotto /local-dem,
 * sia con `vite` sia con `vite preview`. Solo file .png, .json e .pmtiles (con richieste Range, per provare un
 * archivio prima di caricarlo, es. VITE_OSM_TRAILS_URL=/local-dem/osm-trails.pmtiles) dentro la cartella.
 */
export function localDem(dir = 'data/tiles', base = '/local-dem/'): Plugin {
  const root = resolve(dir);
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? '').split('?')[0];
    if (!url.startsWith(base)) return next();
    const file = resolve(root, decodeURIComponent(url.slice(base.length)));
    const type = file.endsWith('.png') ? 'image/png' : file.endsWith('.json') ? 'application/json' : file.endsWith('.geojson') ? 'application/geo+json' : file.endsWith('.pmtiles') ? 'application/vnd.pmtiles' : null;
    if (!type || !file.startsWith(root + sep)) {
      res.statusCode = 403;
      return res.end();
    }
    let size: number;
    try {
      const st = statSync(file);
      if (!st.isFile()) throw new Error('not a file');
      size = st.size;
    } catch {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-cache');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1);
      if (start > end) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${size}`);
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      return void createReadStream(file, { start, end }).pipe(res);
    }
    res.setHeader('Content-Length', String(size));
    createReadStream(file).pipe(res);
  };
  return {
    name: 'local-dem',
    configureServer: (s) => void s.middlewares.use(handler),
    configurePreviewServer: (s) => void s.middlewares.use(handler),
  };
}
