import { describe, expect, it } from 'vitest';
import { computeSegments } from './plan';
import { computeRuns } from './runs';
import { buildSchedule, cellStateAt, capEvents, countEvents, HOW_FALLBACK, WHY_WAIT_BELOW, writeStepStates, type ScheduleOptions } from './schedule';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { createDrawing, demoCloud } from './drawing';

/** Rows given top first (as drawn); returns row-0-at-bottom cells. */
function grid(...top: string[]) {
  const rows = top.length, warps = top[0].length;
  const cells = new Uint8Array(warps * rows);
  top.forEach((s, k) => [...s].forEach((ch, w) => (cells[(rows - 1 - k) * warps + w] = +ch)));
  return { warps, rows, cells };
}
/** order as rows of numbers, top first, like REGION-SCHEDULING §6. */
const table = (order: Uint32Array, warps: number, rows: number) =>
  Array.from({ length: rows }, (_, k) => [...order.subarray((rows - 1 - k) * warps, (rows - k) * warps)]);

function sched(g: ReturnType<typeof grid>, opt: Partial<ScheduleOptions>, extra: { join?: Uint8Array; techKind?: Uint8Array } = {}) {
  const { segments } = computeSegments(g.cells, g.warps, g.rows);
  return buildSchedule({ warps: g.warps, rows: g.rows, color: g.cells, segments, ...extra }, opt);
}

describe('thread runs (CONTRACT §4.3)', () => {
  it('pairs by widest overlap: the U-shape base continues into the wider arm', () => {
    const g = grid('01000', '00000');
    const { segments } = computeSegments(g.cells, 5, 2);
    const runs = computeRuns(segments);
    // row 0: one W segment (gid 0); row 1: W[0,1) gid 1, B gid 2, W[2,5) gid 3
    expect(runs.next[0]).toBe(3);
    expect(runs.runOf[3]).toBe(runs.runOf[0]);
    expect(runs.count).toBe(3);
  });
});

// The step numbers below are REGION-SCHEDULING §6 verbatim (produced there by
// the prototype). They are reproduced with sameColour off: see the note on §8.2.
describe('REGION-SCHEDULING §6 examples', () => {
  const proto = { sameColour: false } as const;

  it('example 1: side by side, RISE_MAX 3', () => {
    const g = grid('001100', '001100', '001100', '001100', '001100', '001100');
    expect(table(sched(g, { ...proto, riseMax: 3 }).order, 6, 6)).toEqual([
      [14, 14, 17, 17, 11, 11],
      [13, 13, 16, 16, 10, 10],
      [12, 12, 15, 15, 9, 9],
      [2, 2, 5, 5, 8, 8],
      [1, 1, 4, 4, 7, 7],
      [0, 0, 3, 3, 6, 6],
    ]);
    expect(table(sched(g, { ...proto, mode: 'rows' }).order, 6, 6)).toEqual([
      [15, 15, 16, 16, 17, 17],
      [12, 12, 13, 13, 14, 14],
      [9, 9, 10, 10, 11, 11],
      [6, 6, 7, 7, 8, 8],
      [3, 3, 4, 4, 5, 5],
      [0, 0, 1, 1, 2, 2],
    ]);
  });

  it('example 2: a region spanning another waits for it (H1), with a wait-below event', () => {
    const g = grid('0000', '0000', '0011', '0011');
    const s = sched(g, { ...proto, riseMax: 3 });
    expect(table(s.order, 4, 4)).toEqual([
      [5, 5, 5, 5],
      [4, 4, 4, 4],
      [1, 1, 3, 3],
      [0, 0, 2, 2],
    ]);
    expect(s.why[2]).toBe(WHY_WAIT_BELOW);
    expect(s.events.filter((e) => e.kind === 'wait-below').map((e) => e.step)).toEqual([2]);
  });

  it('example 3: narrow pocket (POCKET_MIN_W 2, POCKET_MAX_D 2), with and without the rule', () => {
    const g = grid('01000', '01000', '01000', '01000', '01000', '00000');
    expect(table(sched(g, { ...proto, riseMax: Infinity, pocketMinW: 2, pocketMaxD: 2 }).order, 5, 6)).toEqual([
      [15, 12, 5, 5, 5],
      [14, 11, 4, 4, 4],
      [13, 10, 3, 3, 3],
      [7, 9, 2, 2, 2],
      [6, 8, 1, 1, 1],
      [0, 0, 0, 0, 0],
    ]);
    expect(table(sched(g, { ...proto, riseMax: Infinity, pocketMinW: 0 }).order, 5, 6)).toEqual([
      [10, 15, 5, 5, 5],
      [9, 14, 4, 4, 4],
      [8, 13, 3, 3, 3],
      [7, 12, 2, 2, 2],
      [6, 11, 1, 1, 1],
      [0, 0, 0, 0, 0],
    ]);
  });

  it('example 4: a join binds both sides into one step (H3)', () => {
    const g = grid('0011', '0011', '0011', '0011');
    const join = new Uint8Array(3 * 4);
    join[2 * 3 + 1] = 1; // row 2, gap 1
    const s = sched(g, { ...proto, riseMax: 3 }, { join });
    expect(table(s.order, 4, 4)).toEqual([
      [5, 5, 6, 6],
      [4, 4, 4, 4],
      [1, 1, 3, 3],
      [0, 0, 2, 2],
    ]);
    expect(s.events.some((e) => e.kind === 'join' && e.step === 4 && e.warp === 1)).toBe(true);
  });

  it('same-colour preference (Ali, §8.2) changes only the process on example 1', () => {
    const g = grid('001100', '001100', '001100', '001100', '001100', '001100');
    // Left W to 3, then the other W (same colour) to 3, B to the top, then the W columns finish.
    expect(table(sched(g, { riseMax: 3, sameColour: true }).order, 6, 6)).toEqual([
      [14, 14, 11, 11, 17, 17],
      [13, 13, 10, 10, 16, 16],
      [12, 12, 9, 9, 15, 15],
      [2, 2, 8, 8, 5, 5],
      [1, 1, 7, 7, 4, 4],
      [0, 0, 6, 6, 3, 3],
    ]);
  });
});

describe('hard rules on a real drawing', () => {
  const d = demoCloud(96, 60);
  const a = emptyAssignments();
  const b0 = buildFromDrawing(d, a, { slitMinRun: 1 });
  const reg = b0.regions;
  // 戗 on every boundary, a guan region, joins everywhere: worst case for coupling.
  reg.boundaries.forEach((bd) => a.boundaries.set(bd.id, [{ kind: 'qiang', sub: 'changduan', bandWidth: 8, tooth: 2 }]));
  a.defaultEdge = { kind: 'join', interval: 3, minLength: 1 };
  const b = buildFromDrawing(d, a, { slitMinRun: 1 }, reg);
  const s = b.state;
  const inp = { warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: reg.regionId };
  const res = buildSchedule(inp, { riseMax: 3 });

  it('H1: every cell is woven after the cell below it', () => {
    for (let r = 1; r < s.rows; r++)
      for (let w = 0; w < s.warps; w++) expect(res.order[r * s.warps + w] > res.order[(r - 1) * s.warps + w]).toBe(true);
  });

  it('H2/H3/H4: a step is one row; join and tooth edges share a step', () => {
    for (let k = 0; k < res.stepCount; k++) {
      const rows = new Set([...res.cells.subarray(res.cellStart[k], res.cellStart[k + 1])].map((i) => Math.floor(i / s.warps)));
      expect(rows.size).toBe(1);
    }
    const gaps = s.warps - 1;
    for (let r = 0; r < s.rows; r++)
      for (let g = 0; g < gaps; g++) {
        const i = r * s.warps + g;
        if (b.join[r * gaps + g] || b.techKind[i] === 2 || b.techKind[i + 1] === 2) expect(res.order[i]).toBe(res.order[i + 1]);
      }
  });

  it('S1 holds on every step that did not need the fallback', () => {
    const h = new Int32Array(s.warps);
    for (let k = 0; k < res.stepCount; k++) {
      for (let c = res.cellStart[k]; c < res.cellStart[k + 1]; c++) h[res.cells[c] % s.warps]++;
      if (res.how[k] === HOW_FALLBACK) continue;
      for (let w = 1; w < s.warps; w++) expect(Math.abs(h[w] - h[w - 1])).toBeLessThanOrEqual(3);
    }
  });

  it('every cell gets exactly one step; deterministic', () => {
    const seen = new Uint8Array(s.warps * s.rows);
    for (const i of res.cells) seen[i]++;
    expect(seen.every((v) => v === 1)).toBe(true);
    expect(buildSchedule(inp, { riseMax: 3 }).order).toEqual(res.order);
  });

  it("rows mode is v1's row-by-row order", () => {
    const rows = buildSchedule(inp, { mode: 'rows' });
    for (let i = 1; i < rows.order.length; i++) expect(rows.order[i] >= rows.order[i - 1]).toBe(true);
  });

  it('events: at most 8 per step, sorted; every run starts and ends once', () => {
    const per = new Map<number, number>();
    for (const e of res.events) per.set(e.step, (per.get(e.step) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(8);
    for (let i = 1; i < res.events.length; i++) expect(res.events[i].step >= res.events[i - 1].step).toBe(true);
    expect(countEvents(res.events, 'run-start')).toBe(res.runs.count);
    expect(countEvents(res.events, 'run-end')).toBe(res.runs.count);
  });

  it('S2 holds on every step that did not need the fallback (pockets of the default width)', () => {
    const r2 = buildSchedule(inp, { riseMax: 30, pocketMinW: 3, pocketMaxD: 2 });
    const h = new Int32Array(s.warps);
    for (let k = 0; k < r2.stepCount; k++) {
      for (let c = r2.cellStart[k]; c < r2.cellStart[k + 1]; c++) h[r2.cells[c] % s.warps]++;
      if (r2.how[k] === HOW_FALLBACK) continue;
      // Every flat stretch lower than both walls and narrower than 3 is at most 2 deep.
      for (let a = 1; a < s.warps - 1; a++) {
        if (h[a - 1] <= h[a]) continue;
        let b = a;
        while (b < s.warps && h[b] === h[a]) b++;
        if (b >= s.warps || h[b] <= h[a] || b - a >= 3) continue;
        expect(Math.min(h[a - 1], h[b]) - h[a]).toBeLessThanOrEqual(2);
      }
    }
  });

  it('incremental cell-state updates equal a full rewrite at every step', () => {
    const n = s.warps * s.rows;
    const finished = new Uint8Array(n).fill(2);
    const inc = new Uint8Array(n * 4), full = new Uint8Array(n * 4);
    writeStepStates(inc, res, 0, finished);
    let prev = 0;
    for (const k of [1, 5, 4, 40, 39, 200, res.stepCount - 1, 3]) {
      writeStepStates(inc, res, k, finished, prev);
      writeStepStates(full, res, k, finished);
      expect(inc).toEqual(full);
      prev = k;
    }
    writeStepStates(inc, res, -1, finished);
    expect(inc.filter((_, i) => i % 4 === 3).every((v) => v === 2)).toBe(true);
  });

  it('deps point only to the row below and overlap', () => {
    const { rowStart } = res.runs;
    for (let r = 1; r < s.rows; r++)
      for (let k = 0; k < s.segments[r].length; k++) {
        const gid = rowStart[r] + k;
        for (let j = res.deps.start[gid]; j < res.deps.start[gid + 1]; j++) {
          const d = res.deps.ids[j];
          expect(d >= rowStart[r - 1] && d < rowStart[r]).toBe(true);
          const lo = s.segments[r - 1][d - rowStart[r - 1]], up = s.segments[r][k];
          expect(lo.end > up.start && lo.start < up.end).toBe(true);
        }
      }
  });
});

describe('helpers', () => {
  it('cellStateAt', () => {
    expect([cellStateAt(3, 5), cellStateAt(5, 5), cellStateAt(7, 5)]).toEqual([2, 1, 0]);
  });
  it('capEvents merges the overflow of one step', () => {
    const ev = Array.from({ length: 12 }, (_, w) => ({ step: 0, row: 0, kind: 'run-start' as const, warp: w }));
    const out = capEvents(ev);
    expect(out.length).toBe(8);
    expect(out[7].data?.count).toBe(5);
  });
});

describe('performance', () => {
  it('480×300 noise in 12 colours (worst case: thousands of tiny groups)', () => {
    const d = createDrawing(480, 300);
    let x = 12345;
    for (let i = 0; i < d.cells.length; i++) {
      x = (x * 1103515245 + 12345) >>> 0;
      d.cells[i] = (x >>> 16) % 12;
    }
    const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    const s = b.state;
    const inp = { warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: b.regions.regionId };
    const res = buildSchedule(inp);
    const rows = buildSchedule(inp, { mode: 'rows' });
    console.log(`noise 480x300: ${res.stepCount} steps, regions ${res.ms.toFixed(0)} ms, rows ${rows.ms.toFixed(0)} ms`);
    expect(res.ms).toBeLessThan(800);
  });

  it('480×300 demo with 戗 everywhere schedules quickly', () => {
    const d = demoCloud(480, 300);
    const a = emptyAssignments();
    const reg = buildFromDrawing(d, a, { slitMinRun: 1 }).regions;
    reg.boundaries.forEach((bd) => a.boundaries.set(bd.id, [{ kind: 'qiang', sub: 'fengwei', bandWidth: 12, tooth: 3 }]));
    const b = buildFromDrawing(d, a, { slitMinRun: 1 }, reg);
    const s = b.state;
    const res = buildSchedule({ warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: reg.regionId });
    console.log(`schedule 480x300: ${res.stepCount} steps, ${res.ms.toFixed(1)} ms`);
    expect(res.ms).toBeLessThan(100);
  });
});
