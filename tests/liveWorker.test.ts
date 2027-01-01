import { describe, expect, it } from 'vitest';
import { lengthKm, segments, validPoint, type LivePoint } from '../src/live/track';
import { liveIdFrom } from '../src/config/appLinks';
import { handleLive, linkPage, MAX_SESSIONS, serve, shortCode } from '../worker/live';
import segui from '../worker/segui';

const NOW = Date.parse('2027-01-02T10:00:00Z');

describe('punti in diretta', () => {
  it('scarta i punti assurdi', () => {
    expect(validPoint(46.5, 11.3, NOW, 1500.6, NOW)).toEqual([NOW, 46.5, 11.3, 1501]);
    expect(validPoint(99, 11, NOW, null, NOW)).toBeNull();
    expect(validPoint('46', 11, NOW, null, NOW)).toBeNull();
    expect(validPoint(46, 11, NOW - 72 * 3_600_000, null, NOW)).toBeNull();
  });
  it('divide i tratti dopo una lunga pausa', () => {
    const points: LivePoint[] = [[0, 46, 11, null], [60_000, 46.01, 11, null], [10 * 3_600_000, 47, 11, null]];
    expect(segments(points).map((s) => s.length)).toEqual([2, 1]);
    expect(lengthKm(points)).toBeCloseTo(1.11, 2);
  });
});

/** Quanto basta di SQLite per le interrogazioni del server. */
function memory() {
  const sessions: { id: string; token: string; until: number }[] = [];
  const track: Record<string, unknown>[] = [];
  const exec = (q: string, ...v: never[]) => {
    let out: Record<string, never>[] = [];
    const drop = <T>(list: T[], match: (x: T) => boolean) => list.splice(0, list.length, ...list.filter((x) => !match(x)));
    if (q.startsWith('INSERT INTO sessions')) sessions.push({ id: v[0], token: v[1], until: v[2] });
    else if (q.startsWith('SELECT id FROM sessions')) out = sessions.filter((s) => s.until < v[0]) as never;
    else if (q.startsWith('DELETE FROM sessions WHERE until')) drop(sessions, (s) => s.until < v[0]);
    else if (q.startsWith('DELETE FROM sessions WHERE id')) drop(sessions, (s) => s.id === v[0]);
    else if (q.startsWith('SELECT COUNT(*) AS n FROM sessions')) out = [{ n: sessions.length }] as never;
    else if (q.startsWith('SELECT COUNT(*) AS n FROM track')) out = [{ n: track.filter((p) => p.session === v[0]).length }] as never;
    else if (q.startsWith('SELECT token')) out = sessions.filter((s) => s.id === v[0] && s.until >= v[1]) as never;
    else if (q.startsWith('INSERT OR REPLACE INTO track')) track.push({ session: v[0], t: v[1], lat: v[2], lon: v[3], alt: v[4] });
    else if (q.startsWith('SELECT t, lat')) out = track.filter((p) => p.session === v[0]) as never;
    else if (q.startsWith('DELETE FROM track')) drop(track, (p) => p.session === v[0]);
    return { toArray: () => out };
  };
  return { sessions, track, exec };
}

const req = (path: string, method = 'GET', token?: string) => new Request(`https://w.example${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe('/live', () => {
  it('crea una sessione, riceve i punti solo con il suo segreto e li mostra a chi ha il link', async () => {
    const sql = memory();
    const a = (await serve(req('/live/session', 'POST'), sql, NOW).json()) as { id: string; token: string };
    const b = (await serve(req('/live/session', 'POST'), sql, NOW).json()) as { id: string; token: string };
    const points = [[NOW, 46, 11, 1500], ['x']];
    expect(serve(req(`/live/session/${a.id}/points`, 'POST', b.token), sql, NOW, points).status).toBe(401);
    expect(await serve(req(`/live/session/${a.id}/points`, 'POST', a.token), sql, NOW, points).json()).toEqual({ ok: true, presi: 1 });
    expect(((await serve(req(`/live/view/${a.id}`), sql, NOW).json()) as { points: unknown[] }).points).toEqual([[NOW, 46, 11, 1500]]);
    expect(((await serve(req(`/live/view/${b.id}`), sql, NOW).json()) as { points: unknown[] }).points).toEqual([]);
  });
  it('scade dopo 24 ore e si può interrompere', async () => {
    const sql = memory();
    const a = (await serve(req('/live/session', 'POST'), sql, NOW).json()) as { id: string; token: string };
    expect(serve(req(`/live/view/${a.id}`), sql, NOW + 25 * 3_600_000).status).toBe(404);
    expect(serve(req(`/live/session/${a.id}`, 'DELETE', a.token), sql, NOW).status).toBe(200);
    expect(serve(req(`/live/view/${a.id}`), sql, NOW).status).toBe(404);
  });
  it('limita le creazioni per indirizzo e le sessioni attive', () => {
    const sql = memory();
    const recent: number[] = [];
    const create = (at: number, seen = recent) => serve(req('/live/session', 'POST'), sql, at, undefined, seen).status;
    expect([1, 2, 3, 4, 5, 6].map(() => create(NOW))).toEqual([200, 200, 200, 200, 200, 429]);
    for (let i = sql.sessions.length; i < MAX_SESSIONS; i++) create(NOW, []);
    expect(create(NOW, [])).toBe(429);
    expect(create(NOW + 25 * 3_600_000, [])).toBe(200);
  });
  it('crea codici corti che app e sito riconoscono', () => {
    const code = shortCode();
    expect(code).toMatch(/^[A-Za-z0-9]{12}$/);
    for (const url of [`https://segui.x.workers.dev/${code}`, `https://w.example/l/${code}`, `https://app.example/?live=${code}`]) expect(liveIdFrom(url)).toBe(code);
    expect(liveIdFrom(`https://w.example/l/${'a'.repeat(32)}`)).toBe('a'.repeat(32));
    expect(liveIdFrom('https://app.example/?live=abc')).toBeNull();
  });
  it('il Worker «segui» serve il link e rimanda al sito il resto', async () => {
    const env = { APP_URL: 'https://app.example/', APP_CERT_SHA256: 'AA' };
    expect(await segui.fetch(new Request(`https://segui.example/${'Ab3'.repeat(4)}`), env).text()).toContain('?live=Ab3Ab3Ab3Ab3');
    expect(segui.fetch(new Request('https://segui.example/'), env).status).toBe(302);
  });
  it('il link condiviso ha l’anteprima e porta al sito; Android lo riconosce', async () => {
    const page = await linkPage('a'.repeat(32), 'https://app.example/x/').text();
    expect(page).toContain('og:image" content="https://app.example/x/icons/icon-512.png"');
    expect(page).toContain(`url=https://app.example/x/?live=${'a'.repeat(32)}`);
    const links = await handleLive(req('/.well-known/assetlinks.json'), { APP_CERT_SHA256: 'AA:BB' });
    expect(JSON.stringify(await links.json())).toContain('org.alpineearth3d.app');
  });
});
