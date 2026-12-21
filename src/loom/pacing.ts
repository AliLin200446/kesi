/**
 * Pacing of the woven sequence in ③ (UX brief, step 3): how long each step
 * takes when the piece weaves itself.
 *
 *   - The first INTRO steps are slow, so each pass is shown whole (the
 *     shuttle drops, crosses the shed and back, the comb beats): breathing.
 *   - Then it speeds up over RAMP steps to a cruising pace.
 *   - At key moments — the first slit, the first change of shuttle, the
 *     first wait for the block below, and the first of each chosen
 *     technique — it slows for about a second and the moment is named.
 *   - The cruising pace is solved so the whole weave lasts TARGET seconds
 *     (30–40 s). A very small design may finish sooner: steps never go
 *     slower than the intro pace just to fill time.
 *
 * Pure: a table of seconds per step, read at a fractional step. All numbers
 * here are visual choices (playback pacing), not weaving times (C10).
 */
import type { WeaveEvent, WeaveEventKind } from '../contracts';

export const PACING = {
  target: 34, // s, the whole weave
  intro: 4, // steps shown slowly at the start
  introTau: 1.25, // s per intro step (0.8 steps/s: full motion, see LOOM_FULL_MAX_SPS)
  ramp: 16, // steps from the intro pace to cruising
  keyTau: 0.55, // s per step at the heart of a key moment
  keyWidth: 1.2, // steps, the width of the slow-down around a key moment
  finishSeconds: 2.5, // 加速到完成: whatever is left takes this long
} as const;

/** Event kinds whose first occurrence is a key moment, in the order they matter. */
export const KEY_KINDS: WeaveEventKind[] = ['run-start', 'slit-long', 'wait-below', 'join', 'qiang', 'guan-step', 'outline'];

export interface KeyMoment {
  step: number;
  event: WeaveEvent;
}

export interface Pacing {
  stepCount: number;
  /** Seconds for each step. */
  tau: Float32Array;
  /** Total seconds. */
  total: number;
  /** Key moments, by step. */
  keys: KeyMoment[];
}

/**
 * The first event of each key kind. A change of shuttle is a run-start after
 * the first step (the first shuttles just begin).
 */
export function keyMoments(events: WeaveEvent[]): KeyMoment[] {
  const seen = new Set<WeaveEventKind>();
  const out: KeyMoment[] = [];
  for (const e of events) {
    if (!KEY_KINDS.includes(e.kind) || seen.has(e.kind)) continue;
    if (e.kind === 'run-start' && e.step === 0) continue;
    seen.add(e.kind);
    out.push({ step: e.step, event: e });
  }
  return out.sort((a, b) => a.step - b.step);
}

export function buildPacing(stepCount: number, events: WeaveEvent[], opts: Partial<typeof PACING> = {}): Pacing {
  const P = { ...PACING, ...opts };
  const keys = keyMoments(events);
  const tau = new Float32Array(stepCount);
  const fill = (cruise: number) => {
    let sum = 0;
    for (let k = 0; k < stepCount; k++) {
      let t: number;
      if (k < P.intro) t = P.introTau;
      else {
        // Geometric ease from the intro pace down to cruising.
        const f = Math.min(1, (k - P.intro + 1) / P.ramp);
        t = P.introTau * Math.pow(cruise / P.introTau, f);
      }
      for (const m of keys) {
        const d = (k - m.step) / P.keyWidth;
        t = Math.max(t, P.keyTau * Math.exp(-d * d));
      }
      tau[k] = t;
      sum += t;
    }
    return sum;
  };
  // Solve the cruising pace by bisection (the total grows with it).
  let lo = 1e-4, hi: number = P.introTau;
  if (fill(hi) <= P.target) return { stepCount, tau, total: fill(hi), keys };
  for (let i = 0; i < 50; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fill(mid) > P.target) hi = mid;
    else lo = mid;
  }
  const total = fill(lo);
  return { stepCount, tau, total, keys };
}

/** Steps per second at fractional step k. */
export function rateAt(p: Pacing, k: number): number {
  if (p.stepCount === 0) return 1;
  const i = Math.min(p.stepCount - 1, Math.max(0, Math.floor(k)));
  return 1 / p.tau[i];
}

/** Seconds left from step k to the end at this pacing. */
export function secondsLeft(p: Pacing, k: number): number {
  const i = Math.max(0, Math.floor(k));
  if (i >= p.stepCount) return 0;
  let s = p.tau[i] * (1 - (k - i));
  for (let j = i + 1; j < p.stepCount; j++) s += p.tau[j];
  return s;
}
