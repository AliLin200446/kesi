import { describe, expect, it } from 'vitest';
import { buildWeave, type LoomParams } from './build';
import { FLAG_TECHNIQUE_MASK, Technique } from './state';
import { OUTLINE_DEFAULTS, QIANG_DEFAULTS } from './techniques';
import type { RGBAImage } from './resample';

/** w×h image; f(x01) gives the sRGB colour of each column. */
function columns(w: number, h: number, f: (x: number) => [number, number, number]): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = f((x + 0.5) / w);
      data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
    }
  return { width: w, height: h, data };
}

const loom = (over: Partial<LoomParams> = {}): LoomParams => ({
  warps: 32, rowRatio: 0.62, paletteSize: 2, slitMinRun: 3, seed: 1,
  joinMode: 'off', joinInterval: 6, maxSlitLength: 12,
  qiang: { ...QIANG_DEFAULTS }, outline: { ...OUTLINE_DEFAULTS }, ...over,
});

const longest = (b: { stats: { slitLengths: number[] } }) => Math.max(0, ...b.stats.slitLengths);
const lerp = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as [number, number, number];
const gradient = columns(64, 64, (x) => lerp([90, 120, 200], [150, 170, 230], x));

describe('buildWeave wiring (techniques -> state)', () => {
  it('qiang gets the pre-quantisation Lab: a gradient produces teeth, flags and shorter slits', () => {
    const flat = buildWeave(gradient, loom());
    expect(flat.qiangCells).toBe(0);
    expect(longest(flat)).toBe(flat.state.rows); // one full-height slit where k-means splits the ramp
    const q = buildWeave(gradient, loom({ qiang: { ...QIANG_DEFAULTS, mode: 'long', bandWidth: 12, toothLength: 3, maxDeltaE: 60 } }));
    expect(q.qiangCells).toBeGreaterThan(0);
    const f = q.state.flags;
    let tagged = 0;
    for (let i = 0; i < f.length; i++) if ((f[i] & FLAG_TECHNIQUE_MASK) === Technique.Qiang) tagged++;
    expect(tagged).toBe(q.qiangCells);
    expect(longest(q)).toBeLessThan(longest(flat));
  });

  it('a band too narrow for one period is reported as fallback, not silently dropped', () => {
    const b = buildWeave(gradient, loom({ qiang: { ...QIANG_DEFAULTS, mode: 'long', bandWidth: 2, toothLength: 6, maxDeltaE: 60 } }));
    expect(b.qiangCells).toBe(0);
    expect(b.qiangFallbackCells).toBeGreaterThan(0);
  });

  it('outline follows the original contour in the darkest thread, independent of qiang', () => {
    const img = columns(64, 64, (x) => (x < 0.5 ? [20, 20, 20] : [240, 240, 240]));
    const o = buildWeave(img, loom({ outline: { enabled: true, width: 1, minDeltaE: 30 } }));
    expect(o.outlineCells).toBe(o.state.rows); // one warp wide, full height, on the darker side
    const s = o.state;
    const pal = (i: number) => s.palette[s.color[i] * 3];
    for (let i = 0; i < s.color.length; i++)
      if ((s.flags[i] & FLAG_TECHNIQUE_MASK) === Technique.Outline) expect(pal(i)).toBeLessThan(60);
    const oq = buildWeave(gradient, loom({
      qiang: { ...QIANG_DEFAULTS, mode: 'short', bandWidth: 12, toothLength: 3, maxDeltaE: 60 },
      outline: { enabled: true, width: 1, minDeltaE: 5 },
    }));
    const oOnly = buildWeave(gradient, loom({ outline: { enabled: true, width: 1, minDeltaE: 5 } }));
    expect(oq.outlineCells).toBe(oOnly.outlineCells); // teeth are not outlined
  });
});
