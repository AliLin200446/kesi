/**
 * Region scheduling (分区推进): the order in which the cloth is woven.
 * Design: docs/REGION-SCHEDULING.md (confirmed by Ali); data: CONTRACT §6–§7.
 *
 * Unit: a step group, one row's segment(s) woven as one round trip. Segments
 * coupled in a row (H3 搭梭 across a join gap, H4 two colours of one 戗 band
 * across a tooth edge) form one group.
 *
 * Hard rules
 *   H1 fell: a group in row r over warps [a, b) is ready only when every
 *      h[w] == r (the row below is woven and beaten there).
 *   H2 whole step: weaving it sets h[w] = r + 1 over [a, b).
 * Soft rules (tolerances TODO: verify, craft-constants.ts)
 *   S1 neighbouring warps differ by at most riseMax rows.
 *   S2 a pocket (a flat stretch lower than both sides, not at a selvedge)
 *      narrower than pocketMinW warps is at most pocketMaxD rows deep.
 *
 * Greedy choice, deterministic (REGION-SCHEDULING §4):
 *   1. the current run's next group, if ready and S1/S2 hold;
 *   2. with `sameColour`, the lowest-then-leftmost ready group of the current
 *      colour that keeps S1/S2;
 *   3. the lowest-then-leftmost ready group that keeps S1/S2;
 *   4. fallback: the lowest-then-leftmost ready group.
 * After a group the current run is the run of its leftmost segment.
 * mode 'rows' always takes the lowest-then-leftmost ready group: v1's order.
 *
 * Never stuck: a group in the lowest fell row m is always ready (its warps all
 * stand at m, coupled segments share the row), so step 4 always finds one.
 */
import type { Schedule, WeaveEvent } from '../contracts';
import { POCKET_MAX_D_DEFAULT, POCKET_MIN_W_DEFAULT, RISE_MAX_DEFAULT } from './craft-constants';
import { computeRuns, type Runs } from './runs';
import type { Segment } from './state';

/** Why the scheduler left the current run (per step). */
export const WHY_START = 0;
export const WHY_CONTINUE = 1;
export const WHY_RUN_END = 2;
export const WHY_RISE = 3;
export const WHY_POCKET = 4;
export const WHY_WAIT_BELOW = 5;
export const WHY_ROWS = 6;
/** How the next group was chosen (per step). */
export const HOW_CONTINUE = 0;
export const HOW_SAME_COLOUR = 1;
export const HOW_LOWEST = 2;
export const HOW_FALLBACK = 3;

export interface ScheduleInput {
  warps: number;
  rows: number;
  color: ArrayLike<number>;
  segments: Segment[][];
  /** Per gap (row*(warps-1)+g): 1 = 搭梭 join. Couples the two segments (H3). */
  join?: ArrayLike<number>;
  /** Per cell TechLayer R (2 = 戗). A tooth edge couples the two segments (H4). */
  techKind?: ArrayLike<number>;
  /** Per gap: 1 = slit (for 'slit-long' events). */
  slit?: ArrayLike<number>;
  /** Per cell: original region id (for events). */
  regionId?: ArrayLike<number>;
}

export interface ScheduleOptions {
  mode: 'regions' | 'rows';
  riseMax: number;
  pocketMinW: number;
  pocketMaxD: number;
  /** Prefer the current colour when the run cannot go on (REGION-SCHEDULING §8.2). */
  sameColour: boolean;
  /** Slit length at which a 'slit-long' event fires. */
  slitMinRun: number;
}

export const SCHEDULE_DEFAULTS: ScheduleOptions = {
  mode: 'regions',
  riseMax: RISE_MAX_DEFAULT,
  pocketMinW: POCKET_MIN_W_DEFAULT,
  pocketMaxD: POCKET_MAX_D_DEFAULT,
  sameColour: true,
  slitMinRun: 1,
};

export interface ScheduleResult extends Schedule {
  runs: Runs;
  /** Per step: WHY_* and HOW_*. */
  why: Uint8Array;
  how: Uint8Array;
  /** Per step: original region that blocked the run (WHY_WAIT_BELOW), else -1. */
  blockedBy: Int32Array;
  /** Per step: row, first warp, colour, leftmost segment's run. */
  stepRow: Uint32Array;
  stepWarp: Uint32Array;
  stepColor: Uint8Array;
  stepRun: Uint32Array;
  /** Cells of step k: cells[cellStart[k] .. cellStart[k+1]). */
  cellStart: Uint32Array;
  cells: Uint32Array;
  events: WeaveEvent[];
  ms: number;
}

export function buildSchedule(inp: ScheduleInput, opt: Partial<ScheduleOptions> = {}): ScheduleResult {
  const t0 = performance.now();
  const o = { ...SCHEDULE_DEFAULTS, ...opt };
  const { warps: W, rows: R, segments } = inp;
  const gaps = W - 1;
  const runs = computeRuns(segments);
  const rowStart = runs.rowStart;
  const S = rowStart[R];

  // ---- groups: union coupled neighbours within each row ----
  const groupOf = new Int32Array(S).fill(-1);
  const gRow: number[] = [], gA: number[] = [], gB: number[] = [], gFirst: number[] = [], gCount: number[] = [];
  const rowGroupStart = new Uint32Array(R + 1);
  for (let r = 0; r < R; r++) {
    rowGroupStart[r] = gRow.length;
    const segs = segments[r];
    for (let k = 0; k < segs.length; k++) {
      const coupled = k > 0 && (() => {
        const g = segs[k].start - 1; // gap between segment k-1 and k
        if (inp.join && inp.join[r * gaps + g]) return true;
        if (inp.techKind && (inp.techKind[r * W + g] === 2 || inp.techKind[r * W + g + 1] === 2)) return true;
        return false;
      })();
      const gid = rowStart[r] + k;
      if (coupled) {
        const g = gRow.length - 1;
        groupOf[gid] = g;
        gB[g] = segs[k].end;
        gCount[g]++;
      } else {
        groupOf[gid] = gRow.length;
        gRow.push(r);
        gA.push(segs[k].start);
        gB.push(segs[k].end);
        gFirst.push(gid);
        gCount.push(1);
      }
    }
  }
  rowGroupStart[R] = gRow.length;
  const G = gRow.length;

  // ---- readiness bookkeeping (H1) ----
  const h = new Int32Array(W);
  const need = new Int32Array(G);
  for (let g = 0; g < G; g++) need[g] = gRow[g] === 0 ? 0 : gB[g] - gA[g];
  // Ready groups per row, sorted by first warp; minRow is the lowest row
  // that may hold one.
  const readyByRow: number[][] = Array.from({ length: R }, () => []);
  let minRow = 0;
  const addReady = (g: number) => {
    const list = readyByRow[gRow[g]];
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (gA[list[m]] < gA[g]) lo = m + 1;
      else hi = m;
    }
    list.splice(lo, 0, g);
    // removeReady may have skipped past this row while it was empty.
    if (gRow[g] < minRow) minRow = gRow[g];
  };
  const removeReady = (g: number) => {
    const list = readyByRow[gRow[g]];
    list.splice(list.indexOf(g), 1);
    while (minRow < R && readyByRow[minRow].length === 0) minRow++;
  };
  if (R > 0) for (let g = rowGroupStart[0]; g < rowGroupStart[1]; g++) readyByRow[0].push(g);

  const s1 = (g: number) => {
    const hn = gRow[g] + 1, a = gA[g], b = gB[g];
    if (a > 0 && hn - h[a - 1] > o.riseMax) return false;
    if (b < W && hn - h[b] > o.riseMax) return false;
    return true;
  };
  // A pocket beside [a, b) once it stands at hn: the flat stretch next to it,
  // lower than both its walls, not touching a selvedge.
  const pocketOk = (edge: number, dir: -1 | 1, hn: number) => {
    if (edge < 0 || edge >= W) return true;
    const m = h[edge];
    if (hn <= m) return true;
    let w = edge, width = 0;
    while (w >= 0 && w < W && h[w] === m && width < o.pocketMinW) {
      w += dir;
      width++;
    }
    if (width >= o.pocketMinW) return true; // wide enough
    if (w < 0 || w >= W) return true; // reaches the selvedge: not a pocket
    if (h[w] < m) return true; // keeps falling: not a pocket bottom
    return Math.min(h[w], hn) - m <= o.pocketMaxD;
  };
  const s2 = (g: number) => {
    const hn = gRow[g] + 1;
    return pocketOk(gA[g] - 1, -1, hn) && pocketOk(gB[g], 1, hn);
  };
  const soft = (g: number) => s1(g) && s2(g);

  const stepOf = new Int32Array(G).fill(-1);
  const steps: number[] = [];
  const why: number[] = [], how: number[] = [], blocked: number[] = [];
  const events: WeaveEvent[] = [];

  const weave = (g: number) => {
    stepOf[g] = steps.length;
    steps.push(g);
    const r = gRow[g];
    for (let w = gA[g]; w < gB[g]; w++) h[w] = r + 1;
    // (removed from the ready lists by the caller, before new ones are added)
    if (r + 1 >= R) return;
    // Groups above that overlap [a, b) lose that much of their wait.
    const lo = rowGroupStart[r + 1], hi = rowGroupStart[r + 2];
    for (let u = lo; u < hi; u++) {
      if (gB[u] <= gA[g]) continue;
      if (gA[u] >= gB[g]) break;
      need[u] -= Math.min(gB[u], gB[g]) - Math.max(gA[u], gA[g]);
      if (need[u] === 0) addReady(u);
    }
  };

  // First ready group in (row, warp) order that passes `ok`.
  const firstWhere = (ok: (g: number) => boolean): number => {
    for (let r = minRow; r < R; r++) for (const g of readyByRow[r]) if (ok(g)) return g;
    return -1;
  };

  let curRun = -1;
  while (steps.length < G) {
    let g = -1;
    let w = WHY_START, hw = HOW_LOWEST, blk = -1;
    if (o.mode === 'rows') {
      g = firstWhere(() => true);
      w = WHY_ROWS;
    } else {
      if (curRun >= 0) {
        // The current run is the leftmost segment's run of the group just
        // woven; its next segment is in the row above.
        const nx = runs.next[gFirst[steps[steps.length - 1]]];
        if (nx < 0) w = WHY_RUN_END;
        else {
          const ng = groupOf[nx];
          if (need[ng] > 0) {
            w = WHY_WAIT_BELOW;
            // Who is in the way: the lowest unwoven cell under the group.
            let wl = gA[ng];
            for (let x = gA[ng]; x < gB[ng]; x++) if (h[x] < h[wl]) wl = x;
            blk = inp.regionId ? inp.regionId[h[wl] * W + wl] : -1;
          } else if (!s1(ng)) w = WHY_RISE;
          else if (!s2(ng)) w = WHY_POCKET;
          else {
            g = ng;
            w = WHY_CONTINUE;
            hw = HOW_CONTINUE;
          }
        }
      }
      if (g < 0 && o.sameColour && curRun >= 0) {
        const c = runs.color[curRun];
        g = firstWhere((x) => segments[gRow[x]][gFirst[x] - rowStart[gRow[x]]].color === c && soft(x));
        if (g >= 0) hw = HOW_SAME_COLOUR;
      }
      if (g < 0) {
        g = firstWhere(soft);
        hw = HOW_LOWEST;
      }
      if (g < 0) {
        g = firstWhere(() => true);
        hw = HOW_FALLBACK;
      }
    }
    if (g < 0) throw new Error('schedule: no ready group (should be impossible)');
    if (w === WHY_WAIT_BELOW) {
      // Where the waiting happens: the blocked group of the current run.
      const ng = groupOf[runs.next[gFirst[steps[steps.length - 1]]]];
      events.push({ step: steps.length, row: gRow[ng], kind: 'wait-below', warp: gA[ng], regionId: blk >= 0 ? blk : undefined, data: { wovenRow: gRow[g], wovenWarp: gA[g] } });
    }
    why.push(w);
    how.push(hw);
    blocked.push(blk);
    removeReady(g);
    weave(g);
    curRun = runs.runOf[gFirst[g]];
  }

  // ---- outputs ----
  const stepCount = steps.length;
  const order = new Uint32Array(W * R);
  const groupStart = new Uint32Array(stepCount + 1);
  const groupSegs = new Uint32Array(S);
  const stepRow = new Uint32Array(stepCount), stepWarp = new Uint32Array(stepCount);
  const stepColor = new Uint8Array(stepCount), stepRun = new Uint32Array(stepCount);
  const cellStart = new Uint32Array(stepCount + 1);
  const cells = new Uint32Array(W * R);
  let ns = 0, nc = 0;
  for (let k = 0; k < stepCount; k++) {
    const g = steps[k];
    groupStart[k] = ns;
    cellStart[k] = nc;
    for (let s = gFirst[g]; s < gFirst[g] + gCount[g]; s++) groupSegs[ns++] = s;
    const r = gRow[g];
    for (let x = gA[g]; x < gB[g]; x++) {
      order[r * W + x] = k;
      cells[nc++] = r * W + x;
    }
    stepRow[k] = r;
    stepWarp[k] = gA[g];
    stepColor[k] = inp.color[r * W + gA[g]];
    stepRun[k] = runs.runOf[gFirst[g]];
  }
  groupStart[stepCount] = ns;
  cellStart[stepCount] = nc;

  // deps: segments of row r−1 under each segment.
  const depStart = new Uint32Array(S + 1);
  const depIds: number[] = [];
  for (let r = 0; r < R; r++) {
    const segs = segments[r];
    for (let k = 0; k < segs.length; k++) {
      depStart[rowStart[r] + k] = depIds.length;
      if (r === 0) continue;
      const lo = segments[r - 1];
      for (let l = 0; l < lo.length; l++) {
        if (lo[l].end <= segs[k].start) continue;
        if (lo[l].start >= segs[k].end) break;
        depIds.push(rowStart[r - 1] + l);
      }
    }
  }
  depStart[S] = depIds.length;

  // Events from the finished order.
  for (let k = 0; k < stepCount; k++) {
    const g = steps[k], r = gRow[g];
    for (let s = gFirst[g]; s < gFirst[g] + gCount[g]; s++) {
      const seg = segments[r][s - rowStart[r]];
      const run = runs.runOf[s];
      const reg = inp.regionId ? inp.regionId[r * W + seg.start] : undefined;
      if (runs.first[run] === s) events.push({ step: k, row: r, kind: 'run-start', warp: seg.start, runId: run, regionId: reg });
      if (runs.next[s] < 0) events.push({ step: k, row: r, kind: 'run-end', warp: seg.end - 1, runId: run, regionId: reg });
      if (inp.join && s > gFirst[g] && inp.join[r * gaps + seg.start - 1])
        events.push({ step: k, row: r, kind: 'join', warp: seg.start - 1 });
    }
  }
  if (inp.slit && gaps > 0) {
    const minRun = Math.max(1, o.slitMinRun);
    for (let g = 0; g < gaps; g++) {
      let len = 0;
      for (let r = 0; r < R; r++) {
        len = inp.slit[r * gaps + g] ? len + 1 : 0;
        if (len === minRun) {
          const i = r * W + g;
          events.push({ step: Math.max(order[i], order[i + 1]), row: r, kind: 'slit-long', warp: g });
        }
      }
    }
  }
  if (inp.techKind && inp.regionId) {
    const kinds: Record<number, WeaveEvent['kind']> = { 1: 'outline', 2: 'qiang', 4: 'guan-step' };
    const first = new Map<string, number>();
    for (let i = 0; i < W * R; i++) {
      const kind = kinds[inp.techKind[i]];
      if (!kind) continue;
      const id = `${kind}:${inp.regionId[i]}`;
      const prev = first.get(id);
      if (prev === undefined || order[i] < order[prev]) first.set(id, i);
    }
    for (const [id, i] of first) {
      const kind = id.slice(0, id.indexOf(':')) as WeaveEvent['kind'];
      events.push({ step: order[i], row: Math.floor(i / W), kind, warp: i % W, regionId: inp.regionId[i] });
    }
  }
  return {
    mode: o.mode,
    stepCount,
    groupStart,
    groupSegs,
    order,
    deps: { start: depStart, ids: Uint32Array.from(depIds) },
    runs,
    why: Uint8Array.from(why),
    how: Uint8Array.from(how),
    blockedBy: Int32Array.from(blocked),
    stepRow,
    stepWarp,
    stepColor,
    stepRun,
    cellStart,
    cells,
    events: capEvents(events),
    ms: performance.now() - t0,
  };
}

const KIND_ORDER: WeaveEvent['kind'][] = [
  'wait-below', 'run-start', 'run-end', 'join', 'slit-long', 'turn-slit', 'qiang', 'outline', 'guan-step', 'jie',
];

/**
 * Sort by step, warp, kind; keep at most 8 per step (CONTRACT §7). The
 * overflow is merged by kind: one entry per kind with `data.count`, so a
 * count per kind is never lost. The first n events stay as they are, with n
 * the largest that leaves room for one entry per overflowing kind.
 */
export function capEvents(ev: WeaveEvent[]): WeaveEvent[] {
  ev.sort((a, b) => a.step - b.step || a.warp - b.warp || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const out: WeaveEvent[] = [];
  for (let i = 0; i < ev.length; ) {
    let j = i;
    while (j < ev.length && ev[j].step === ev[i].step) j++;
    const group = ev.slice(i, j);
    if (group.length <= 8) out.push(...group);
    else {
      let n = 8;
      const kindsAfter = (k: number) => new Set(group.slice(k).map((e) => e.kind)).size;
      while (n > 0 && n + kindsAfter(n) > 8) n--;
      out.push(...group.slice(0, n));
      const merged = new Map<string, WeaveEvent & { data: Record<string, number | string> }>();
      for (const e of group.slice(n)) {
        const m = merged.get(e.kind);
        if (m) m.data.count = (m.data.count as number) + 1;
        else merged.set(e.kind, { ...e, data: { ...(e.data ?? {}), count: 1 } });
      }
      out.push(...merged.values());
    }
    i = j;
  }
  return out;
}

/** Count events of a kind, including merged ones (data.count). */
export function countEvents(ev: WeaveEvent[], kind: WeaveEvent['kind']): number {
  let n = 0;
  for (const e of ev) if (e.kind === kind) n += typeof e.data?.count === 'number' ? (e.data.count as number) : 1;
  return n;
}

/**
 * Write the cell states for step k into an RGBA state buffer's A channel
 * (CONTRACT §5.1): steps below k beaten, step k laid, later steps unwoven;
 * k < 0 restores `finished`. With `fromK` (the step the buffer shows now,
 * ≥ 0) only the cells of the steps in between are rewritten.
 */
export function writeStepStates(
  packed: Uint8Array,
  sch: Pick<ScheduleResult, 'order' | 'cellStart' | 'cells'>,
  k: number,
  finished: Uint8Array,
  fromK = -1,
): void {
  const n = finished.length;
  if (k < 0) {
    for (let i = 0; i < n; i++) packed[i * 4 + 3] = finished[i];
    return;
  }
  const state = (st: number) => (st < k ? 2 : st === k ? 1 : 0);
  if (fromK < 0) {
    for (let i = 0; i < n; i++) packed[i * 4 + 3] = state(sch.order[i]);
    return;
  }
  const lo = Math.min(fromK, k), hi = Math.max(fromK, k);
  for (let st = lo; st <= hi; st++)
    for (let c = sch.cellStart[st]; c < sch.cellStart[st + 1]; c++) packed[sch.cells[c] * 4 + 3] = state(st);
}

/** Cell state while weaving: steps below k beaten, step k laid, the rest unwoven (REGION-SCHEDULING §7). */
export function cellStateAt(order: number, k: number): 0 | 1 | 2 {
  return order < k ? 2 : order === k ? 1 : 0;
}
