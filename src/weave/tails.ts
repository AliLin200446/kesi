/**
 * Thread tails (线头, CONTRACT §4.4, SPEC §6.5 / §8.3).
 *
 * Every shuttle run leaves exactly two tails on the back: one where its
 * first pick enters, one where its last pick ends. The shuttle enters a row
 * from the segment's left end and makes a round trip (2 picks per row, the
 * `picks = segments × 2` count of §6.6), so it starts and ends on the left:
 * the start tail is at the left end of the run's first segment, the end tail
 * at the left end of its last. TODO: verify the entry side with a weaver.
 *
 * The data only says where a tail is and whose it is. Its look (length,
 * direction, curl, sag) is hashed from the tail's seed, so the same cloth
 * always gets the same tails; the shapes are visual choices.
 */
import type { Tail } from '../contracts';
import type { Segment } from './state';
import type { Runs } from './runs';
import { hash01 } from './qiang-boundary';
import {
  TAIL_ANGLE_SPREAD, TAIL_CURL_AMP, TAIL_CURL_CYCLES, TAIL_LEN_MAX, TAIL_LEN_MIN, TAIL_LIFT, TAIL_SAG, TAIL_WIDTH, TAIL_WIDTH_JITTER,
} from './craft-constants';

export function computeTails(segments: Segment[][], runs: Runs, seed: number): Tail[] {
  const out: Tail[] = [];
  const segAt = (gid: number) => {
    // rowStart is sorted: binary search for the row.
    let lo = 0, hi = segments.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (runs.rowStart[m] <= gid) lo = m;
      else hi = m - 1;
    }
    return { row: lo, seg: segments[lo][gid - runs.rowStart[lo]] };
  };
  for (let id = 0; id < runs.count; id++) {
    let g = runs.first[id];
    const a = segAt(g);
    while (runs.next[g] >= 0) g = runs.next[g];
    const b = segAt(g);
    const color = runs.color[id];
    out.push({ runId: id, end: 'start', row: a.row, warp: a.seg.start, color, seed: tailSeed(seed, id, 0) });
    out.push({ runId: id, end: 'end', row: b.row, warp: b.seg.start, color, seed: tailSeed(seed, id, 1) });
  }
  return out;
}

export function tailSeed(seed: number, runId: number, end: 0 | 1): number {
  return Math.floor(hash01(seed, runId, end, 0x7a11) * 4294967296) >>> 0;
}

/** Hashed look of one tail, in cloth units (x in warp pitches, y physical, row 0 at the bottom). */
export interface TailShape {
  x: number; y: number;      // anchor
  angle: number;             // initial direction, radians from +x
  len: number;
  amp: number;               // curl amplitude, fraction of len
  freq: number;              // curl cycles over the length
  phase: number;
  sag: number;               // how far the end drops under gravity, fraction of len
  width: number;
  lift: number;              // how far the middle lifts off the back
}

/** Cloth extent for keeping tails on the back (warps, physical height). */
export interface TailBounds { warps: number; rows: number }

const lerp = (r: [number, number], t: number) => r[0] + (r[1] - r[0]) * t;

export function tailShape(t: Tail, cellAspect: number, bounds?: TailBounds): TailShape {
  const h = (k: number) => hash01(t.seed, k);
  // Anchor at the left turn of the first (start) or last (end) pick in the row.
  const y = (t.row + (t.end === 'start' ? 0.25 : 0.75)) * cellAspect;
  const s: TailShape = {
    x: t.warp + 0.1, y,
    angle: Math.PI + (h(1) - 0.5) * TAIL_ANGLE_SPREAD,
    len: TAIL_LEN_MIN + h(2) * (TAIL_LEN_MAX - TAIL_LEN_MIN),
    amp: lerp(TAIL_CURL_AMP, h(3)),
    freq: lerp(TAIL_CURL_CYCLES, h(4)),
    phase: 6.2831853 * h(5),
    sag: lerp(TAIL_SAG, h(6)),
    width: TAIL_WIDTH * (1 + TAIL_WIDTH_JITTER * (2 * h(7) - 1)),
    lift: 0,
  };
  if (bounds) keepOnCloth(s, bounds.warps, bounds.rows * cellAspect);
  s.lift = TAIL_LIFT * s.len * (0.5 + h(8));
  return s;
}

/**
 * A tail lies on the back of the cloth, so it cannot leave it: turn it back
 * (mirror left/right, then lessen the sag, then point it up) and, as a last
 * resort, shorten it. Deterministic.
 */
function keepOnCloth(s: TailShape, W: number, H: number): void {
  const m = 0.3;
  const outside = () => {
    for (let k = 1; k <= 16; k++) {
      const [x, y] = tailPoint(s, k / 16);
      if (x < m || x > W - m || y < m || y > H - m) return true;
    }
    return false;
  };
  if (!outside()) return;
  const [ex] = tailPoint(s, 1);
  if (ex < m || ex > W - m) s.angle = Math.PI - s.angle;            // mirror left/right
  if (outside()) s.sag = 0;
  if (outside()) {
    const [, ey] = tailPoint(s, 1);
    if (ey < m || ey > H - m) s.angle = -s.angle;                     // mirror up/down
  }
  for (let k = 0; k < 12 && outside(); k++) s.len *= 0.8;
}

/** Point on the tail's centre line at t ∈ [0,1]. Mirrored in tails.vert. */
export function tailPoint(s: TailShape, t: number): [number, number] {
  const dx = Math.cos(s.angle), dy = Math.sin(s.angle);
  const curl = s.len * s.amp * Math.sin(6.2831853 * s.freq * t + s.phase) - s.len * s.amp * Math.sin(s.phase);
  return [
    s.x + s.len * t * dx - dy * curl,
    s.y + s.len * t * dy + dx * curl - s.len * s.sag * t * t,
  ];
}

/**
 * Weaving step from which each tail is there (CONTRACT §5.1 / §6: `order`
 * holds step numbers): the start tail with its run's first pick, the end
 * tail once its last group is done (cut).
 */
export function tailAppearSteps(tails: Tail[], order: ArrayLike<number>, warps: number): Float32Array {
  const out = new Float32Array(tails.length);
  tails.forEach((t, i) => {
    const o = order[t.row * warps + t.warp];
    out[i] = t.end === 'start' ? o : o + 1;
  });
  return out;
}

/** Indices of the tails drawn as strips: a hashed, uniform subset of at most `cap`. */
export function selectTails(tails: Tail[], cap: number): Uint32Array {
  const idx = Array.from(tails.keys());
  if (tails.length > cap) {
    const rank = tails.map((t) => hash01(t.seed, 0x51));
    idx.sort((a, b) => rank[a] - rank[b]);
    idx.length = Math.max(0, cap);
    idx.sort((a, b) => a - b);
  }
  return Uint32Array.from(idx);
}

/** Floats per instance in the GPU buffer (tails.vert: aA, aB, aC). */
export const TAIL_FLOATS = 12;

export function tailInstances(tails: Tail[], drawn: Uint32Array, cellAspect: number, bounds?: TailBounds): Float32Array {
  const out = new Float32Array(drawn.length * TAIL_FLOATS);
  drawn.forEach((ti, k) => {
    const s = tailShape(tails[ti], cellAspect, bounds);
    out.set([s.x, s.y, s.angle, s.len, s.amp, s.freq, s.phase, s.sag, s.width, s.lift, tails[ti].color, 0], k * TAIL_FLOATS);
  });
  return out;
}

/**
 * Fuzz layer (SPEC §8.3): per cell, the area of tail thread lying behind it
 * (as a fraction of the cell) and its mean colour, splatted along each
 * tail's centre line. `palette` is linear RGB per colour index.
 */
export interface Fuzz { coverage: Float32Array; rgb: Float32Array }

function splat(f: Fuzz, s: TailShape, color: number, sign: number, warps: number, rows: number, cellAspect: number, palette: Float32Array): void {
  const n = Math.max(4, Math.ceil(s.len * 4));
  const dA = (sign * (s.len / n) * s.width) / cellAspect;
  for (let k = 0; k < n; k++) {
    const [x, y] = tailPoint(s, (k + 0.5) / n);
    const cx = Math.floor(x), cy = Math.floor(y / cellAspect);
    if (cx < 0 || cy < 0 || cx >= warps || cy >= rows) continue;
    const c = cy * warps + cx;
    f.coverage[c] += dA;
    f.rgb[c * 3] += dA * palette[color * 3];
    f.rgb[c * 3 + 1] += dA * palette[color * 3 + 1];
    f.rgb[c * 3 + 2] += dA * palette[color * 3 + 2];
  }
}

export function tailFuzz(
  tails: Tail[], warps: number, rows: number, cellAspect: number,
  palette: Float32Array, include?: (i: number) => boolean,
): Fuzz {
  const f: Fuzz = { coverage: new Float32Array(warps * rows), rgb: new Float32Array(warps * rows * 3) };
  tails.forEach((t, i) => {
    if (include && !include(i)) return;
    splat(f, tailShape(t, cellAspect, { warps, rows }), t.color, 1, warps, rows, cellAspect, palette);
  });
  return f;
}

/**
 * Fuzz that follows the weaving: only tails whose appearance step is ≤ k
 * count. Moving k adds or removes just the tails in between (they are kept
 * sorted by step), for both layers: all tails, and those beyond the cap.
 */
export class FuzzTimeline {
  readonly all: Fuzz;
  readonly rest: Fuzz;
  private order: number[];
  private shapes: TailShape[];
  private shown = 0; // tails order[0 .. shown) are in

  constructor(
    private tails: Tail[], private steps: Float32Array, private isDrawn: Uint8Array,
    private warps: number, private rows: number, private cellAspect: number, private palette: Float32Array,
  ) {
    const n = warps * rows;
    this.all = { coverage: new Float32Array(n), rgb: new Float32Array(n * 3) };
    this.rest = { coverage: new Float32Array(n), rgb: new Float32Array(n * 3) };
    this.order = Array.from(tails.keys()).sort((a, b) => steps[a] - steps[b] || a - b);
    this.shapes = tails.map((t) => tailShape(t, cellAspect, { warps, rows }));
  }

  /** Show the tails there at step k (Infinity: all). Returns whether anything changed. */
  setStep(k: number): boolean {
    let p = this.shown;
    while (p < this.order.length && this.steps[this.order[p]] <= k) this.apply(this.order[p++], 1);
    while (p > 0 && this.steps[this.order[p - 1]] > k) this.apply(this.order[--p], -1);
    const changed = p !== this.shown;
    this.shown = p;
    return changed;
  }

  private apply(i: number, sign: number): void {
    const a = [this.shapes[i], this.tails[i].color, sign, this.warps, this.rows, this.cellAspect, this.palette] as const;
    splat(this.all, ...a);
    if (!this.isDrawn[i]) splat(this.rest, ...a);
  }
}

/** RGBA8 texture: rgb = mean colour × min(1, coverage) (premultiplied, linear), a = min(1, coverage). */
export function packFuzz(f: Fuzz, out?: Uint8Array): Uint8Array {
  const n = f.coverage.length;
  out ??= new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = f.coverage[i];
    if (c <= 1e-6) {
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = 0;
      continue;
    }
    const a = Math.min(1, c);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(255 * Math.min(1, (f.rgb[i * 3 + k] / c) * a));
    out[i * 4 + 3] = Math.round(255 * a);
  }
  return out;
}
