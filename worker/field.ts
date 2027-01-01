/**
 * /field/<modello>/AAAA/MM/GG/HHMMZ/<istante>/<riquadro>/<gruppo>: una parte delle variabili del tempo significativo o del vento di un riquadro, lette
 * dal file `.om` di Open-Meteo e ritagliate, così il telefono fa una richiesta invece di molte. Si accettano
 * solo il modello e i percorsi previsti: non è un proxy. Il file di una corsa non cambia, la risposta si tiene in cache.
 */
import { BlockCacheBackend, LruBlockCache, OmDataType, OmFileReader, OmHttpBackend } from '@openmeteo/file-reader';
import { cellWindow, encodeField, FIELD_MODEL, groupsOf } from '../src/weather/field';
import { corsHeaders } from './patProxy';

const PATH = new RegExp(`^/field/${FIELD_MODEL}/(\\d{4}/\\d{2}/\\d{2}/\\d{4}Z/\\d{4}-\\d{2}-\\d{2}T\\d{4})/([a-z0-9-]{1,8})/([0-8])$`);
const SOURCE = `https://openmeteo.s3.amazonaws.com/data_spatial/${FIELD_MODEL}`;

export async function handleField(req: Request, env: { ALLOWED_ORIGINS?: string }, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('metodo non ammesso', { status: 405, headers: cors });
  const url = new URL(req.url);
  const m = PATH.exec(url.pathname);
  const window = m && cellWindow(m[2]);
  const names = m && groupsOf(m[2])[Number(m[3])];
  if (!m || !window || !names) return new Response('riquadro non ammesso', { status: 400, headers: cors });

  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`${url.origin}${url.pathname}`);
  let res = await cache.match(key);
  if (!res) {
    try {
      // Cache dei blocchi per richiesta: nei Worker le promesse non si condividono tra richieste.
      const backend = new BlockCacheBackend(new OmHttpBackend({ url: `${SOURCE}/${m[1]}.om` }), new LruBlockCache(64 * 1024, 64), 0n, (base: bigint, block: number) => base + BigInt(block));
      const root = await OmFileReader.create(backend);
      const ranges = [{ start: window.y0, end: window.y1 }, { start: window.x0, end: window.x1 }];
      // Insieme: l'indice e i blocchi comuni si chiedono una volta sola.
      const read = await Promise.all(
        names.map(async (name) => {
          const variable = await root.getChildByName(name);
          if (!variable) throw new Error(`manca ${name}`);
          return [name, await variable.read({ type: OmDataType.FloatArray, ranges })] as const;
        }),
      );
      const data = new Map<string, ArrayLike<number>>(read);
      // Non si comprime qui (costerebbe calcolo): con questo tipo lo fa la rete di Cloudflare.
      res = new Response(encodeField(window, data), { headers: { 'Content-Type': 'application/x-protobuf', 'Cache-Control': 'public, max-age=86400, immutable' } });
      ctx.waitUntil(cache.put(key, res.clone()));
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode === 404 ? 404 : 502;
      return new Response(`dati non disponibili: ${e instanceof Error ? e.message : String(e)}`, { status, headers: cors });
    }
  }
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}
