import { describe, expect, it } from 'vitest';
import { colorizeShadow, padForShadow, shadowMask } from '../src/dem/shadow';
import { parseShadowUrl, SHADOW_PROTOCOL, shadowTilesUrl } from '../src/dem/shadowTiles';

const N = 64;
const M = 32;

/** Tessera N×N: quota 0 a ovest di `edge`, `high` m da `edge` in poi (un gradino che guarda a ovest). */
function step(edge: number, high: number): Float32Array {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = i >= edge ? high : 0;
  return h;
}

describe('shadowMask', () => {
  it('sole da est a 45°: il gradino alto 20 m (1 m a pixel) ombreggia i 20 pixel a ovest', () => {
    const mask = shadowMask(padForShadow(step(40, 20), N, {}, M), N, M, 1, 90, 45);
    const at = (i: number, j = 10): number => mask[j * N + i];
    expect(at(30)).toBe(1); // 10 pixel prima del gradino: il raggio sale 10 m, il gradino ne ha 20
    expect(at(21)).toBe(1);
    expect(at(15)).toBe(0); // 25 pixel prima: il raggio è già a 25 m, sopra il gradino
    expect(at(50)).toBe(0); // sul gradino alto: al sole
  });

  it('più il sole è basso, più l’ombra è lunga', () => {
    const count = (alt: number): number => shadowMask(padForShadow(step(40, 20), N, {}, M), N, M, 1, 90, alt).reduce((a, b) => a + b, 0);
    expect(count(20)).toBeGreaterThan(count(45));
    expect(count(45)).toBeGreaterThan(count(70));
  });

  it('sole da ovest: il gradino non fa ombra a ovest (la fa a est, ma lì è più alto di tutto)', () => {
    const mask = shadowMask(padForShadow(step(40, 20), N, {}, M), N, M, 1, 270, 45);
    expect(mask.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('terreno piano: nessuna ombra, qualunque sole sopra l’orizzonte', () => {
    const flat = new Float32Array(N * N).fill(100);
    for (const az of [0, 90, 200, 315]) {
      expect(shadowMask(padForShadow(flat, N, {}, M), N, M, 2, az, 10).reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it('sole sotto l’orizzonte: tutto in ombra', () => {
    const mask = shadowMask(padForShadow(step(40, 20), N, {}, M), N, M, 1, 180, -3);
    expect(mask.every((v) => v === 1)).toBe(true);
  });

  it('il passo a terra conta: con pixel da 2 m l’ombra è lunga la metà in pixel', () => {
    const mask = shadowMask(padForShadow(step(40, 20), N, {}, M), N, M, 2, 90, 45);
    const at = (i: number): number => mask[10 * N + i];
    expect(at(35)).toBe(1); // 5 pixel = 10 m: raggio a 10 m < 20 m
    expect(at(28)).toBe(0); // 12 pixel = 24 m: raggio sopra il gradino
  });

  it('pixel senza quota (NaN): non sono mai un ostacolo e non sono in ombra', () => {
    const h = new Float32Array(N * N).fill(NaN);
    const mask = shadowMask(padForShadow(h, N, {}, M), N, M, 1, 90, 30);
    expect(mask.reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe('padForShadow', () => {
  it('senza vicine il margine è NaN (niente versanti inventati)', () => {
    const p = padForShadow(new Float32Array(N * N).fill(5), N, {}, M);
    const w = N + 2 * M;
    expect(p[0]).toBeNaN();
    expect(p[M * w + M]).toBe(5);
    expect(p[M * w + M - 1]).toBeNaN();
  });

  it('con una vicina a est il margine contiene le sue quote', () => {
    const east = new Float32Array(N * N).fill(9);
    const p = padForShadow(new Float32Array(N * N).fill(5), N, { east }, M);
    const w = N + 2 * M;
    expect(p[M * w + M + N]).toBe(9);
    expect(p[M * w + M + N - 1]).toBe(5);
    expect(p[M * w + M + N + M - 1]).toBe(9);
  });

  it('l’ombra di un picco nella tessera vicina attraversa il bordo (nessuna giunzione)', () => {
    // Picco di 50 m alla colonna 100 di una griglia 2N×N, ritagliata in due tessere; sole da est a 45°.
    const left = new Float32Array(N * N);
    const right = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) right[j * N + i] = N + i >= 100 ? 50 : 0;
    const withNb = shadowMask(padForShadow(left, N, { east: right }, 48), N, 48, 1, 90, 45); // margine 48 > 37 pixel
    const without = shadowMask(padForShadow(left, N, {}, 48), N, 48, 1, 90, 45);
    // Colonna 63: il picco è 37 pixel più in là, il raggio sale 37 m < 50 m: in ombra, ma solo se la vicina c'è.
    expect(withNb[10 * N + 63]).toBe(1);
    expect(without[10 * N + 63]).toBe(0);
    // Colonna 40: 60 pixel dal picco, il raggio sale 60 m > 50 m: al sole in entrambi i casi.
    expect(withNb[10 * N + 40]).toBe(0);
  });
});

describe('colorizeShadow', () => {
  it('colora solo l’ombra', () => {
    const mask = new Uint8Array([1, 0]);
    const rgba = new Uint8ClampedArray(8);
    colorizeShadow(mask, rgba);
    expect(rgba[3]).toBeGreaterThan(100);
    expect(rgba[7]).toBe(0);
  });
});

describe('URL delle tessere d’ombra', () => {
  it('il sole è arrotondato a mezzo grado e l’URL si rilegge', () => {
    const url = shadowTilesUrl(SHADOW_PROTOCOL, 143.26, 38.71).replace('{z}/{x}/{y}', '15/17455/11634');
    expect(url).toBe(`${SHADOW_PROTOCOL}://15/17455/11634?az=143.5&alt=38.5`);
    expect(parseShadowUrl(url)).toEqual({ z: 15, x: 17455, y: 11634, azimuth: 143.5, altitude: 38.5 });
  });

  it('altezza negativa (notte) e URL non validi', () => {
    expect(parseShadowUrl(`${SHADOW_PROTOCOL}://12/1/2?az=10&alt=-3.5`).altitude).toBe(-3.5);
    expect(() => parseShadowUrl('hdshadow://12/1/2')).toThrow();
  });
});

describe('ShadowTiles: richieste superate', () => {
  it('una tessera chiesta per un sole che non è più quello attuale non viene calcolata', async () => {
    const { ShadowTiles } = await import('../src/dem/shadowTiles');
    let letture = 0;
    const hd = { pixelHeights: async () => (letture++, new Float32Array(256 * 256)), peek: () => undefined } as never;
    const st = new ShadowTiles(() => hd);
    st.setCurrent(180, 30);
    await expect(st.tile(15, 100, 100, 120, 20)).rejects.toMatchObject({ name: 'AbortError' });
    expect(letture).toBe(0);
    const ac = new AbortController();
    ac.abort();
    await expect(st.tile(15, 100, 100, 180, 30, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
