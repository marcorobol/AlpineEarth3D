import { describe, expect, it } from 'vitest';
import { projectSun } from '../src/map/sunSky';

describe('projectSun', () => {
  it('il sole davanti alla camera, all\'altezza dell\'orizzonte, sta al centro con pitch 90°', () => {
    const s = projectSun(180, 0, 180, 90, 36.87, 800, 600);
    expect(s.inFront).toBe(true);
    expect(s.x).toBeCloseTo(400, 3);
    expect(s.y).toBeCloseTo(300, 3);
  });
  it('più in alto dell\'orizzonte sta sopra il centro, a destra se è a destra della vista', () => {
    const up = projectSun(180, 10, 180, 90, 36.87, 800, 600);
    expect(up.y).toBeLessThan(300);
    expect(up.x).toBeCloseTo(400, 3);
    // guardando a sud, l'ovest è a destra
    const right = projectSun(200, 0, 180, 90, 36.87, 800, 600);
    expect(right.x).toBeGreaterThan(400);
  });
  it('guardando dall\'altra parte, o a picco, il sole non c\'è', () => {
    expect(projectSun(0, 20, 180, 80, 36.87, 800, 600).inFront).toBe(false);
    expect(projectSun(180, 20, 180, 0, 36.87, 800, 600).inFront).toBe(false);
  });
  it('scala con il campo di vista: 18,4° sopra il centro = bordo alto con fov 36,87°', () => {
    const s = projectSun(180, 18.435, 180, 90, 36.87, 800, 600);
    expect(s.y).toBeCloseTo(0, 0);
  });
});

const M = { left: 30, right: 110, top: 40, bottom: 120 };

describe('edgePoint e direzione', () => {
  it('sole fuori dallo schermo in alto: icona sul bordo alto, freccia in su', async () => {
    const { edgePoint } = await import('../src/map/sunSky');
    const s = projectSun(180, 40, 180, 80, 36.87, 800, 600);
    expect(s.visible).toBe(false);
    expect(s.dy).toBeLessThan(-0.9);
    const e = edgePoint(s.dx, s.dy, 800, 600, M);
    expect(e.y).toBeCloseTo(40, 3);
    expect(e.x).toBeCloseTo(400, 0);
  });
  it('sole alla destra: bordo destro; dietro la camera: dalla parte in cui girarsi', async () => {
    const { edgePoint } = await import('../src/map/sunSky');
    const e = edgePoint(1, 0, 800, 600, M);
    expect(e.x).toBeCloseTo(690, 3);
    const back = projectSun(250, 10, 180, 80, 36.87, 800, 600); // ovest-sudovest, guardando a sud: dietro/destra
    expect(back.visible).toBe(false);
    expect(back.dx).toBeGreaterThan(0);
  });
});

describe('sunMarker', () => {
  it('uscendo dall\'alto resta sulla verticale del sole, sul limite, con la freccia in su', async () => {
    const { sunMarker } = await import('../src/map/sunSky');
    const s = projectSun(165, 40, 180, 80, 36.87, 800, 600);
    expect(s.visible).toBe(false);
    const k = sunMarker(s, 800, 600, M);
    expect(k.clamped).toBe(true);
    expect(k.y).toBeCloseTo(M.top, 3);
    expect(k.x).toBeCloseTo(Math.min(Math.max(s.x, M.left), 800 - M.right), 3);
    expect(k.angle).toBeCloseTo(-Math.PI / 2, 1);
  });
  it('dentro l\'area utile il segno è sul sole e non ha freccia', async () => {
    const { sunMarker } = await import('../src/map/sunSky');
    const s = projectSun(180, 0, 180, 90, 36.87, 800, 600);
    const k = sunMarker(s, 800, 600, M);
    expect(k.clamped).toBe(false);
    expect(k.x).toBeCloseTo(s.x, 3);
  });
});
