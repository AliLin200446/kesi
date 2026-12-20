import { describe, expect, it } from 'vitest';
import { computeSegments } from './plan';
import { computeRuns } from './runs';
import { computeTails, FuzzTimeline, packFuzz, selectTails, tailAppearSteps, tailFuzz, tailPoint, tailShape } from './tails';
import { buildSchedule } from './schedule';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { createDrawing, demoCloud } from './drawing';
import { TAIL_LEN_MAX, TAIL_LEN_MIN } from './craft-constants';

const grid = (rows: string[]) => {
  // rows[0] is the TOP row as written; row 0 of the grid is the bottom.
  const R = rows.length, W = rows[0].length;
  const color = new Uint8Array(W * R);
  rows.forEach((line, i) => [...line].forEach((ch, x) => (color[(R - 1 - i) * W + x] = Number(ch))));
  return { W, R, color };
};

describe('tails from runs (CONTRACT §4.4)', () => {
  it('two tails per run, at the left end of its first and last segment', () => {
    // A 0-region with a 1-island that splits it for two rows.
    const g = grid([
      '000000',
      '001100',
      '001100',
      '000000',
    ]);
    const segs = computeSegments(g.color, g.W, g.R).segments;
    const runs = computeRuns(segs);
    const tails = computeTails(segs, runs, 1);
    expect(tails.length).toBe(runs.count * 2);
    for (let id = 0; id < runs.count; id++) {
      const [s, e] = tails.filter((t) => t.runId === id);
      expect(s.end).toBe('start');
      expect(e.end).toBe('end');
      expect(s.row).toBe(runs.r0[id]);
      expect(e.row).toBe(runs.r1[id] - 1);
      expect(s.color).toBe(runs.color[id]);
      // Anchors are segment left ends in their rows.
      expect(segs[s.row].some((x) => x.start === s.warp && x.color === s.color)).toBe(true);
      expect(segs[e.row].some((x) => x.start === e.warp && x.color === e.color)).toBe(true);
    }
    // The island is one run from row 1 to row 2 starting at warp 2.
    const island = tails.filter((t) => t.color === 1);
    expect(island.map((t) => [t.end, t.row, t.warp])).toEqual([['start', 1, 2], ['end', 2, 2]]);
  });

  it('is deterministic; the seed changes the look, not the anchors', () => {
    const d = demoCloud(96, 60);
    const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    const runs = computeRuns(b.state.segments);
    const a1 = computeTails(b.state.segments, runs, 1);
    const a2 = computeTails(b.state.segments, runs, 1);
    const b1 = computeTails(b.state.segments, runs, 2);
    expect(a2).toEqual(a1);
    expect(b1.map((t) => [t.row, t.warp])).toEqual(a1.map((t) => [t.row, t.warp]));
    expect(b1.filter((t, i) => t.seed !== a1[i].seed).length).toBeGreaterThan(a1.length * 0.99);
  });

  it('more fragmented colour areas leave more tails (SPEC §8.3)', () => {
    const count = (d: ReturnType<typeof createDrawing>) => {
      const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
      return computeTails(b.state.segments, computeRuns(b.state.segments), 1).length;
    };
    const cloud = demoCloud(96, 60);
    const noise = createDrawing(96, 60);
    let x = 7;
    for (let i = 0; i < noise.cells.length; i++) {
      x = (x * 1103515245 + 12345) >>> 0;
      noise.cells[i] = (x >>> 16) % 5;
    }
    expect(count(noise)).toBeGreaterThan(count(cloud) * 10);
  });
});

describe('tail shapes', () => {
  it('start at the anchor, within the length limits, end lower than a level tail would', () => {
    for (let s = 0; s < 200; s++) {
      const sh = tailShape({ runId: s, end: s % 2 ? 'end' : 'start', row: 10, warp: 20, color: 0, seed: s * 7919 }, 1.6);
      expect(tailPoint(sh, 0)[0]).toBeCloseTo(sh.x, 6);
      expect(tailPoint(sh, 0)[1]).toBeCloseTo(sh.y, 6);
      expect(sh.len).toBeGreaterThanOrEqual(TAIL_LEN_MIN);
      expect(sh.len).toBeLessThanOrEqual(TAIL_LEN_MAX);
      // Away from the segment: the tail's end is left of its anchor.
      expect(tailPoint(sh, 1)[0]).toBeLessThan(sh.x);
    }
  });
});

describe('LOD', () => {
  it('cap picks a stable subset of the requested size', () => {
    const d = demoCloud(96, 60);
    const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    const tails = computeTails(b.state.segments, computeRuns(b.state.segments), 1);
    expect(selectTails(tails, 1e9).length).toBe(tails.length);
    const cap = Math.floor(tails.length / 3);
    const sub = selectTails(tails, cap);
    expect(sub.length).toBe(cap);
    expect(selectTails(tails, cap)).toEqual(sub);
    expect(selectTails(tails, 0).length).toBe(0);
    // Uniform: not just the first ones.
    expect(sub[sub.length - 1]).toBeGreaterThan(tails.length / 2);
  });

  it('fuzz keeps the thread area: drawn + rest = all; one tail has its own colour', () => {
    const d = demoCloud(96, 60);
    const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    const s = b.state;
    const tails = computeTails(s.segments, computeRuns(s.segments), 1);
    const pal = new Float32Array(32 * 3).map((_, i) => ((i * 37) % 97) / 97);
    const drawn = new Set(selectTails(tails, 20));
    const all = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal);
    const a = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal, (i) => drawn.has(i));
    const r = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal, (i) => !drawn.has(i));
    for (let c = 0; c < all.coverage.length; c++) expect(a.coverage[c] + r.coverage[c]).toBeCloseTo(all.coverage[c], 5);
    // Total area: every tail inside the cloth deposits len × width.
    const sum = all.coverage.reduce((p, v) => p + v, 0) * s.cellAspect;
    let inside = 0;
    for (const t of tails) {
      const sh = tailShape(t, s.cellAspect);
      const [ex, ey] = tailPoint(sh, 1);
      if (ex > 1 && ey > 1 && ex < s.warps - 1 && ey < s.rows * s.cellAspect - 1) inside += sh.len * sh.width;
    }
    expect(sum).toBeGreaterThanOrEqual(inside * 0.999);

    const t0 = tails.find((t) => t.warp > TAIL_LEN_MAX + 2 && t.row > TAIL_LEN_MAX)!;
    const one = tailFuzz([t0], s.warps, s.rows, s.cellAspect, pal);
    const packed = packFuzz(one);
    const c = one.coverage.findIndex((v) => v > 0);
    const a8 = packed[c * 4 + 3] / 255;
    for (let k = 0; k < 3; k++) expect(packed[c * 4 + k] / 255).toBeCloseTo(pal[t0.color * 3 + k] * a8, 1);
  });
});

describe('tails stay on the back of the cloth', () => {
  it('blank drawing (every tail at warp 0) and demo: every point inside, all area kept by the fuzz', () => {
    for (const d of [createDrawing(60, 40), demoCloud(96, 60)]) {
      const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
      const s = b.state;
      const bounds = { warps: s.warps, rows: s.rows };
      const tails = computeTails(s.segments, computeRuns(s.segments), 1);
      let area = 0;
      for (const t of tails) {
        const sh = tailShape(t, s.cellAspect, bounds);
        area += sh.len * sh.width;
        for (let k = 0; k <= 32; k++) {
          const [x, y] = tailPoint(sh, k / 32);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(s.warps);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(s.rows * s.cellAspect);
        }
      }
      const pal = new Float32Array(96).fill(0.5);
      const f = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal);
      const sum = f.coverage.reduce((p, v) => p + v, 0) * s.cellAspect;
      expect(sum / area).toBeGreaterThan(0.99);
    }
  });
});

describe('tails follow the weaving', () => {
  const d = demoCloud(96, 60);
  const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
  const s = b.state;
  const tails = computeTails(s.segments, computeRuns(s.segments), 1);
  const sch = buildSchedule({ warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: b.regions.regionId });
  const steps = tailAppearSteps(tails, sch.order, s.warps);

  it('start tail with its first pick, end tail one step after its last group', () => {
    tails.forEach((t, i) => {
      const o = sch.order[t.row * s.warps + t.warp];
      expect(steps[i]).toBe(t.end === 'start' ? o : o + 1);
      if (t.end === 'end') expect(steps[i]).toBeGreaterThan(steps[i - 1]); // after its own start
    });
  });

  it('incremental fuzz equals a direct splat at every step, forwards and back', () => {
    const pal = new Float32Array(96).map((_, i) => (i % 7) / 7);
    const isDrawn = new Uint8Array(tails.length);
    selectTails(tails, 10).forEach((i) => (isDrawn[i] = 1));
    const tl = new FuzzTimeline(tails, steps, isDrawn, s.warps, s.rows, s.cellAspect, pal);
    for (const k of [0, 40, 400, 12, Infinity, 3, sch.stepCount]) {
      tl.setStep(k);
      const all = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal, (i) => steps[i] <= k);
      const rest = tailFuzz(tails, s.warps, s.rows, s.cellAspect, pal, (i) => steps[i] <= k && !isDrawn[i]);
      for (let c = 0; c < all.coverage.length; c++) {
        expect(tl.all.coverage[c]).toBeCloseTo(all.coverage[c], 4);
        expect(tl.rest.coverage[c]).toBeCloseTo(rest.coverage[c], 4);
      }
    }
    tl.setStep(-1);
    expect(packFuzz(tl.all).every((v) => v === 0)).toBe(true);
  });
});
