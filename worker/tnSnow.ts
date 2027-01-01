/**
 * `GET /tn-snow?parte=0|1`: l'ultima altezza della neve delle stazioni di Meteotrentino sopra i 1000 m, in una
 * risposta sola invece di una richiesta per stazione dal telefono. In due parti: il piano gratuito ammette al più 50
 * richieste in uscita per chiamata. Dati CC BY 4.0; cache di 30 minuti. Solo origini ammesse.
 */
import { METEOTRENTINO, parseTrentinoList } from '../src/stations/data';
import { corsHeaders, type Env } from './patProxy';

const CACHE_S = 1800;
const MIN_M = 1000;
const PARTS = 2;
const MAX_STATIONS = 45;
const UA = 'alpine-earth-3d (mappa personale; neve delle stazioni, in cache 30 minuti)';

export interface SnowMeasure {
  lat: number;
  lng: number;
  altitude: number;
  /** cm */
  snow: number;
  time: string;
}

/** Solo l'ultimo valore: gli XML sono lunghi (due giorni di misure) e il calcolo nel Worker è poco. */
export function lastSnow(xml: string): { snow: number; time: string } | undefined {
  const from = xml.lastIndexOf('<snow_depth');
  if (from < 0) return;
  const block = xml.slice(from, from + 600);
  const date = /<date>([^<]*)<\/date>/.exec(block)?.[1];
  const value = /<value>([^<]*)<\/value>/.exec(block)?.[1];
  // «2026-12-30T22:00:00+01»: l'offset senza minuti non è accettato da Date.
  const time = Date.parse((date ?? '').replace(/([+-]\d\d)$/, '$1:00'));
  const snow = Number(value);
  return Number.isFinite(time) && value?.trim() && snow >= 0 && snow < 1000 ? { snow, time: new Date(time).toISOString() } : undefined;
}

export async function handleTnSnow(req: Request, env: Env, fetchFn: typeof fetch = fetch, cache: Cache | null = typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('Metodo non ammesso', { status: 405, headers: cors });
  const part = new URL(req.url).searchParams.get('parte');
  if (part !== '0' && part !== '1') return new Response('parte: 0 o 1', { status: 400, headers: cors });
  const key = new Request(`${new URL(req.url).origin}/tn-snow?parte=${part}`);
  let stored = await cache?.match(key);
  if (!stored) {
    const text = async (url: string): Promise<string> => {
      const res = await fetchFn(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    };
    let out: SnowMeasure[];
    try {
      const stations = parseTrentinoList(await text(`${METEOTRENTINO}/getListOfMeteoStations`))
        .filter((s) => (s.altitude ?? 0) >= MIN_M)
        .filter((_, i) => i % PARTS === Number(part))
        .slice(0, MAX_STATIONS);
      const found = await Promise.all(
        stations.map(async (s) => {
          const last = await text(`${METEOTRENTINO}/getLastDataOfMeteoStation?codice=${encodeURIComponent(s.code!)}`).then(lastSnow, () => undefined);
          return last && Date.now() - Date.parse(last.time) < 86_400_000 ? [{ lat: s.lat, lng: s.lng, altitude: s.altitude!, ...last }] : [];
        }),
      );
      out = found.flat();
    } catch {
      return new Response('Stazioni non disponibili', { status: 502, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    stored = new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_S}` } });
    await cache?.put(key, stored.clone());
  }
  return new Response(stored.body, { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_S}` } });
}
