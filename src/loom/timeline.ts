/**
 * The shuttle choreography on the loom (Phase 7b, B2), derived from the
 * schedule: which shuttle (= run, decision C7) weaves which segment at each
 * step, and where every shuttle is at a fractional step k.
 *
 * One step = one group (CONTRACT §6): one or more segments of one row woven
 * as one round trip. Each segment's run has its own shuttle; coupled
 * segments (搭梭, 戗) pass together.
 *
 * Full motion (slow playback, ≤ LOOM_FULL_MAX_SPS steps/s), per step:
 *   drop from the rack (skipped when the run wove the previous step too),
 *   out and back through the shed (two picks: one round trip),
 *   the comb (木梳) beats the weft down,
 *   back to the rack (skipped when the run weaves the next step too).
 * Fast playback: the shuttle just slides from one end of its segment to the
 * other. Phase lengths are visual choices (no hand times, decision C10).
 */
import type { ScheduleResult } from '../weave/schedule';
import type { Segment } from '../weave/state';

/** Above this many steps per second only the simple slide is shown. */
// Visual choices (playback pacing), TODO: verify against filmed weaving.
export const LOOM_FULL_MAX_SPS = 4;

/** Phase boundaries inside one step (full motion). Visual choices. */
export const PHASE = { drop: 0.15, passEnd: 0.72, beatEnd: 0.88 } as const;

export interface LoomPass {
  run: number;
  row: number;
  x0: number; // first warp
  x1: number; // past the last warp
  color: number;
}

export interface LoomTimeline {
  stepCount: number;
  passStart: Uint32Array; // passes of step k: passes[passStart[k] .. passStart[k+1])
  passes: LoomPass[];
  runCount: number;
  runColor: Uint8Array;
  runFirst: Int32Array; // first and last step of each run (-1: never woven)
  runLast: Int32Array;
  /** Runs in order of their first step (the rack order). */
  rackOrder: Uint32Array;
}

export function buildLoomTimeline(sch: ScheduleResult, segments: Segment[][]): LoomTimeline {
  const { runs } = sch;
  const passStart = new Uint32Array(sch.stepCount + 1);
  const passes: LoomPass[] = [];
  const runFirst = new Int32Array(runs.count).fill(-1);
  const runLast = new Int32Array(runs.count).fill(-1);
  const rowOf = (g: number) => {
    let lo = 0, hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (runs.rowStart[mid] <= g) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  for (let k = 0; k < sch.stepCount; k++) {
    passStart[k] = passes.length;
    for (let i = sch.groupStart[k]; i < sch.groupStart[k + 1]; i++) {
      const g = sch.groupSegs[i];
      const row = rowOf(g);
      const seg = segments[row][g - runs.rowStart[row]];
      const run = runs.runOf[g];
      passes.push({ run, row, x0: seg.start, x1: seg.end, color: seg.color });
      if (runFirst[run] < 0) runFirst[run] = k;
      runLast[run] = k;
    }
  }
  passStart[sch.stepCount] = passes.length;
  const rackOrder = Uint32Array.from({ length: runs.count }, (_, i) => i).sort((a, b) => {
    const fa = runFirst[a] < 0 ? Infinity : runFirst[a], fb = runFirst[b] < 0 ? Infinity : runFirst[b];
    return fa - fb || a - b;
  });
  return { stepCount: sch.stepCount, passStart, passes, runCount: runs.count, runColor: runs.color, runFirst, runLast, rackOrder };
}

/** One shuttle off the rack at step k. */
export interface ActiveShuttle {
  run: number;
  row: number;
  color: number;
  /** Shuttle centre across the cloth, in warps from the left. */
  x: number;
  /** 0 hanging on the rack .. 1 down in the shed. */
  down: number;
  /** Weft laid so far behind it: warps [weftA, weftB]; empty when weftA ≥ weftB. */
  weftA: number;
  weftB: number;
  /** 0 the weft lies in the shed .. 1 beaten into its row. */
  beat: number;
}

export interface LoomFrame {
  step: number;
  phase: number;
  full: boolean;
  active: ActiveShuttle[];
  /** Which warps are up (0 or 1, alternates per pick) and how wide the shed is open (0..1). */
  parity: number;
  open: number;
  /** The comb over the segments of this step, or null. press: 0 resting above .. 1 on the fell. */
  comb: { x0: number; x1: number; row: number; press: number; show: number } | null;
  /** Step whose cells are beaten (cells with order < texStep), for the cloth on the loom. */
  texStep: number;
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** State of the loom at fractional step k (k ≥ stepCount: finished, all shuttles on the rack). */
export function loomFrameAt(tl: LoomTimeline, k: number, stepsPerSec: number): LoomFrame {
  const full = stepsPerSec <= LOOM_FULL_MAX_SPS;
  if (!(k < tl.stepCount) || k < 0) {
    return { step: tl.stepCount, phase: 0, full, active: [], parity: 0, open: 0.25, comb: null, texStep: tl.stepCount };
  }
  const s = Math.floor(k), p = k - s;
  const active: ActiveShuttle[] = [];
  const a = tl.passStart[s], b = tl.passStart[s + 1];
  let x0 = Infinity, x1 = -Infinity, row = 0;
  for (let i = a; i < b; i++) {
    const ps = tl.passes[i];
    x0 = Math.min(x0, ps.x0);
    x1 = Math.max(x1, ps.x1);
    row = ps.row;
    const L = ps.x0, R = ps.x1;
    if (!full) {
      const x = L + (R - L) * p;
      active.push({ run: ps.run, row: ps.row, color: ps.color, x, down: 1, weftA: L, weftB: x, beat: 0 });
      continue;
    }
    const prevSame = s > 0 && runIn(tl, s - 1, ps.run);
    const nextSame = s + 1 < tl.stepCount && runIn(tl, s + 1, ps.run);
    const t0 = prevSame ? 0 : PHASE.drop;
    let down = 1, x = L, weftB = L, beat = 0;
    if (p < t0) down = smooth(p / t0);
    else if (p < PHASE.passEnd) {
      const f = (p - t0) / (PHASE.passEnd - t0);
      // Out to the far end, then back: one round trip.
      x = f < 0.5 ? L + (R - L) * smooth(2 * f) : R - (R - L) * smooth(2 * f - 1);
      weftB = f < 0.5 ? x : R;
    } else {
      weftB = R;
      beat = smooth((p - PHASE.passEnd) / (PHASE.beatEnd - PHASE.passEnd));
      if (!nextSame && p > PHASE.beatEnd) down = 1 - smooth((p - PHASE.beatEnd) / (1 - PHASE.beatEnd));
    }
    active.push({ run: ps.run, row: ps.row, color: ps.color, x, down, weftA: L, weftB, beat });
  }
  let parity = 0, open = 0.7, comb: LoomFrame['comb'] = null, texStep = s;
  if (full) {
    const f = (p - PHASE.drop) / (PHASE.passEnd - PHASE.drop);
    parity = f < 0.5 ? 0 : 1;
    open = p < PHASE.passEnd ? smooth(p / 0.12) : 1 - smooth((p - PHASE.passEnd) / (PHASE.beatEnd - PHASE.passEnd));
    const press = smooth((p - PHASE.passEnd) / (PHASE.beatEnd - PHASE.passEnd));
    const show = smooth((p - (PHASE.passEnd - 0.06)) / 0.06) * (1 - smooth((p - PHASE.beatEnd) / 0.08));
    comb = Number.isFinite(x0) ? { x0, x1, row, press, show } : null;
    // The weft is in the cloth once it has been beaten.
    texStep = p >= PHASE.beatEnd ? s + 1 : s;
  } else parity = p < 0.5 ? 0 : 1;
  return { step: s, phase: p, full, active, parity, open, comb, texStep };
}

function runIn(tl: LoomTimeline, k: number, run: number): boolean {
  for (let i = tl.passStart[k]; i < tl.passStart[k + 1]; i++) if (tl.passes[i].run === run) return true;
  return false;
}

/**
 * Rack slots: at most `max`. Run r hangs in slot rank(r) mod slots; when more
 * runs than slots share a slot, the slot shows the earliest one not yet
 * finished at step s (or the last one once all are done).
 */
export function rackAssignment(tl: LoomTimeline, s: number, max: number): { slots: number; shown: Int32Array } {
  const slots = Math.max(1, Math.min(max, tl.runCount));
  const shown = new Int32Array(slots).fill(-1);
  for (let rank = 0; rank < tl.rackOrder.length; rank++) {
    const r = tl.rackOrder[rank];
    const slot = rank % slots;
    const cur = shown[slot];
    if (cur < 0) shown[slot] = r;
    else if (tl.runLast[cur] < s) shown[slot] = r; // the earlier one is done: the next takes the hook
  }
  return { slots, shown };
}

/** Per warp: height (rows) of the beaten cloth, from cell states (A of the packed state, 2 = beaten). */
export function fellRows(packed: Uint8Array, warps: number, rows: number, out = new Float32Array(warps)): Float32Array {
  out.fill(0);
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) if (packed[(r * warps + w) * 4 + 3] === 2) out[w] = r + 1;
  return out;
}
