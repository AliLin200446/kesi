/**
 * The numbers quoted in docs/submission/ (ABSTRACT.md, SOURCES.md). If one of
 * these fails, the text is wrong too: change both. All of them are counts on
 * KESI's own drawings, not measurements of woven cloth.
 */
import { describe, expect, it } from 'vitest';
import type { Assignments, Drawing } from '../contracts';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { buildWeave } from './build';
import { QIANG_BAND_WIDTH_DEFAULT, QIANG_TOOTH_LENGTH_DEFAULT } from './craft-constants';
import { demoCloud } from './drawing';
import { cloudSubject, sampleSwatch } from './guide';
import { computeRegions } from './regions';
import { buildSchedule } from './schedule';
import { makeTestPattern } from './test-pattern';

const open = (lengths: ArrayLike<number>) => {
  const l = Array.from(lengths);
  return { slits: l.length, longest: Math.max(...l), openRows: l.reduce((a, x) => a + x, 0) };
};
const weave = (d: Drawing, change: (a: Assignments) => void = () => {}) => {
  const a = emptyAssignments();
  change(a);
  return buildFromDrawing(d, a, { slitMinRun: 1 });
};
const hatch = (b: number) => (a: Assignments) =>
  void a.boundaries.set(b, [{ kind: 'qiang', sub: 'changduan', bandWidth: QIANG_BAND_WIDTH_DEFAULT, tooth: QIANG_TOOTH_LENGTH_DEFAULT }]);

describe('finding 1: a slit needs one row, not three (test pattern, 480 × 186, 12 colours)', () => {
  const count = (slitMinRun: number) => open(buildWeave(makeTestPattern(), {
    warps: 480, rowRatio: 0.62, paletteSize: 12, seed: 1, slitMinRun, joinMode: 'off', joinInterval: 6, maxSlitLength: 12,
    qiang: { mode: 'off', bandWidth: 12, toothLength: 3, maxDeltaE: 30 }, outline: { enabled: false, width: 1, minDeltaE: 30 },
  }).stats.slitLengths);
  it('the three-row threshold missed 912 of 1,953 open gaps (47%)', () => {
    const all = count(1), v1 = count(3);
    expect(all.openRows).toBe(1953);
    expect(v1.openRows).toBe(1041);
    expect(Math.round((100 * (all.openRows - v1.openRows)) / all.openRows)).toBe(47);
    expect(all.slits - v1.slits).toBe(801); // slits one or two rows long: the steps of curves and diagonals
  });
});

describe('finding 2: hatching redistributes the opening, it does not close it', () => {
  it('one straight edge (the 22-row sample): one slit of 22 rows becomes 22 of one row', () => {
    const d = sampleSwatch();
    expect(open(weave(d).stats.slitLengths)).toEqual({ slits: 1, longest: 22, openRows: 22 });
    expect(open(weave(d, hatch(0)).stats.slitLengths)).toEqual({ slits: 22, longest: 1, openRows: 22 });
  });
  it('the sample cloud, 长短戗 along its outer edge: 221 slits become 265, the longest 9 rows becomes 5, 288 open rows stay 288', () => {
    const d = demoCloud();
    const { boundary } = cloudSubject(computeRegions(d.cells, d.warps, d.rows));
    expect(open(weave(d).stats.slitLengths)).toEqual({ slits: 221, longest: 9, openRows: 288 });
    expect(open(weave(d, hatch(boundary)).stats.slitLengths)).toEqual({ slits: 265, longest: 5, openRows: 288 });
  });
});

describe('finding 3: block by block and row by row are two orders of the same steps (the sample cloud)', () => {
  const b = weave(demoCloud());
  const s = b.state;
  const run = (mode: 'regions' | 'rows') =>
    buildSchedule({ warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: b.regions.regionId }, { mode });
  const changes = (x: ReturnType<typeof run>) => x.stepRun.reduce((n, v, k) => n + (k > 0 && v !== x.stepRun[k - 1] ? 1 : 0), 0);
  it('weaves every cell once either way; 45 changes of shuttle against 382', () => {
    const regions = run('regions'), rows = run('rows');
    expect(regions.stepCount).toBe(rows.stepCount);
    for (const x of [regions, rows]) expect(new Set(x.cells).size).toBe(s.warps * s.rows);
    expect(regions.order).not.toEqual(rows.order);
    expect(changes(regions)).toBe(45);
    expect(changes(rows)).toBe(382);
  });
});
