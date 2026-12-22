import { describe, expect, it } from 'vitest';
import { clothSurface, fitOrbit, orbitFrame, orbitPick, turnTo, type Orbit, type Surface } from './orbit';

const S: Surface = { width: 240, height: 242, bend: 0.3, wave: 0.4 };

/** Project a world point to device px (y down) with the orbit's matrix. */
function project(o: Orbit, p: [number, number, number], vw: number, vh: number): [number, number] {
  const m = orbitFrame(o, vw / vh).viewProj;
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [((x / w + 1) / 2) * vw, (1 - (y / w + 1) / 2) * vh];
}

describe('orbit camera', () => {
  it('picking inverts the projection on the bent surface, from several angles', () => {
    const vw = 1600, vh = 1000;
    for (const [yaw, pitch, k] of [[0, 0, 1], [0.6, 0.3, 0.5], [-0.9, -0.2, 0.3], [Math.PI - 0.4, 0.1, 0.6]]) {
      const o = { ...fitOrbit(S, vw, vh), yaw, pitch };
      o.dist *= k;
      for (const [u, v] of [[0.5, 0.5], [0.3, 0.6], [0.62, 0.41]]) {
        const p = clothSurface(S, u, v);
        const [px, py] = project(o, p, vw, vh);
        const hit = orbitPick(o, S, px, py, vw, vh);
        expect(hit).not.toBeNull();
        expect(hit![0] / S.width).toBeCloseTo(u, 2);
        expect(hit![1] / S.height).toBeCloseTo(v, 2);
      }
    }
  });

  it('fit shows the whole cloth face-on', () => {
    const vw = 1600, vh = 1000;
    const o = fitOrbit({ ...S, bend: 0, wave: 0 }, vw, vh);
    for (const [u, v] of [[0, 0], [1, 1], [0, 1], [1, 0]]) {
      const [px, py] = project(o, clothSurface({ ...S, bend: 0, wave: 0 }, u, v), vw, vh);
      expect(px >= 0 && px <= vw && py >= 0 && py <= vh).toBe(true);
    }
  });
});

describe('framing (finished screen, turn over)', () => {
  const s = { width: 240, height: 242, bend: 0, wave: 0 };
  const vw = 1440, vh = 900;
  /** Screen rectangle of the cloth, px. */
  const rect = (o: Orbit) => {
    const m = orbitFrame(o, vw / vh).viewProj;
    const xs: number[] = [], ys: number[] = [];
    for (const u of [0, 1]) for (const v of [0, 1]) {
      const p = clothSurface(s, u, v);
      const c = (i: number) => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
      xs.push((c(0) / c(3) * 0.5 + 0.5) * vw);
      ys.push((0.5 - (c(1) / c(3)) * 0.5) * vh);
    }
    return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  };
  it('keeps the cloth inside the free area, front and back', () => {
    const fit = fitOrbit(s, vw, vh, 36, 645, 76, 72);
    const back = { ...fit };
    turnTo(back, Math.PI, fit);
    for (const o of [fit, back]) {
      const r = rect(o);
      expect(r.l).toBeGreaterThanOrEqual(36);
      expect(r.r).toBeLessThanOrEqual(vw - 645);
      expect(r.t).toBeGreaterThanOrEqual(76);
      expect(r.b).toBeLessThanOrEqual(vh - 72);
    }
    expect(rect(back).l).toBeCloseTo(rect(fit).l, 3);
  });
  it('close up, turning keeps the spot that is looked at', () => {
    const fit = fitOrbit(s, vw, vh, 36, 645, 76, 72);
    const o = { ...fit, dist: fit.dist * 0.01, tx: 40, tz: 0 };
    turnTo(o, Math.PI, fit);
    expect(Math.abs(o.tx - 40)).toBeLessThan(Math.abs(fit.tx) * 0.03);
  });
});
