import { describe, expect, it } from 'vitest';
import { clothSurface, fitOrbit, orbitFrame, orbitPick, type Orbit, type Surface } from './orbit';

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
