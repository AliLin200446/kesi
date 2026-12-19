/**
 * Weaving plan: derive shuttle passes and slits from the colour grid.
 * Pure functions over typed arrays so they can be unit tested on tiny grids.
 */
import {
  FLAG_JOIN_LEFT,
  FLAG_JOIN_RIGHT,
  FLAG_SLIT_LEFT,
  FLAG_SLIT_RIGHT,
  FLAG_TECHNIQUE_MASK,
  Technique,
  type Segment,
  type WeaveState,
} from './state';

/**
 * Split every row into runs of one colour. Each run is one shuttle's
 * back-and-forth within its colour area (通经断纬: the weft never crosses
 * into a neighbouring colour).
 */
export function computeSegments(
  color: ArrayLike<number>,
  warps: number,
  rows: number,
): { segments: Segment[][]; segmentIndex: Uint16Array } {
  const segments: Segment[][] = [];
  const segmentIndex = new Uint16Array(warps * rows);
  for (let r = 0; r < rows; r++) {
    const row: Segment[] = [];
    const base = r * warps;
    let start = 0;
    for (let w = 1; w <= warps; w++) {
      if (w === warps || color[base + w] !== color[base + start]) {
        const k = row.length;
        row.push({ start, end: w, color: color[base + start] });
        for (let i = start; i < w; i++) segmentIndex[base + i] = k;
        start = w;
      }
    }
    segments.push(row);
  }
  return { segments, segmentIndex };
}

/**
 * Slit rule (缝).
 *
 * Consider the gap between warp w and warp w+1. In row r it is a colour
 * boundary when color[r][w] != color[r][w+1]: the left weft turns around
 * warp w, the right weft turns around warp w+1, and nothing binds the two
 * warps together in that row.
 *
 * One such row on its own is closed up by the rows above and below. A slit
 * opens only when the SAME gap is a boundary for at least `minRun`
 * consecutive rows. Horizontal boundaries never produce slits, because a
 * change of colour between rows leaves every warp gap bound within each row.
 *
 * Returns a per-gap mask: slit[r * (warps - 1) + w] = 1 when the gap to the
 * right of warp w is part of a visible slit in row r.
 */
export function detectSlits(
  color: ArrayLike<number>,
  warps: number,
  rows: number,
  minRun: number,
): Uint8Array {
  const gaps = warps - 1;
  const slit = new Uint8Array(Math.max(0, gaps) * rows);
  if (gaps <= 0) return slit;
  const run = Math.max(1, Math.floor(minRun));
  for (let w = 0; w < gaps; w++) {
    let runStart = -1;
    for (let r = 0; r <= rows; r++) {
      const boundary =
        r < rows && color[r * warps + w] !== color[r * warps + w + 1];
      if (boundary) {
        if (runStart < 0) runStart = r;
      } else if (runStart >= 0) {
        if (r - runStart >= run) {
          for (let k = runStart; k < r; k++) slit[k * gaps + w] = 1;
        }
        runStart = -1;
      }
    }
  }
  return slit;
}

/** Write slit bits into the cells on either side of each slit gap. */
export function applySlitFlags(state: WeaveState, slit: Uint8Array): void {
  const { warps, rows, flags } = state;
  const gaps = warps - 1;
  for (let i = 0; i < flags.length; i++) flags[i] &= ~(FLAG_SLIT_LEFT | FLAG_SLIT_RIGHT);
  for (let r = 0; r < rows; r++) {
    for (let w = 0; w < gaps; w++) {
      if (slit[r * gaps + w]) {
        flags[r * warps + w] |= FLAG_SLIT_RIGHT;
        flags[r * warps + w + 1] |= FLAG_SLIT_LEFT;
      }
    }
  }
}

export interface PlanStats {
  totalShuttlePasses: number;
  maxShuttlesPerRow: number;
  meanShuttlesPerRow: number;
  slitCells: number;
  /** Lengths (in rows) of every distinct slit. */
  slitLengths: number[];
}

export function planStats(state: WeaveState, slit: Uint8Array): PlanStats {
  let total = 0;
  let max = 0;
  for (const row of state.segments) {
    total += row.length;
    if (row.length > max) max = row.length;
  }
  const gaps = state.warps - 1;
  let slitCells = 0;
  const slitLengths: number[] = [];
  for (let w = 0; w < gaps; w++) {
    let len = 0;
    for (let r = 0; r <= state.rows; r++) {
      const on = r < state.rows && slit[r * gaps + w] === 1;
      if (on) {
        len++;
        slitCells++;
      } else if (len > 0) {
        slitLengths.push(len);
        len = 0;
      }
    }
  }
  return {
    totalShuttlePasses: total,
    maxShuttlesPerRow: max,
    meanShuttlesPerRow: state.rows ? total / state.rows : 0,
    slitCells,
    slitLengths,
  };
}

export type JoinMode = 'off' | 'all' | 'threshold';

export interface JoinOptions {
  mode: JoinMode;
  /** Rows between joins along one slit. */
  interval: number;
  /** In 'threshold' mode only slits longer than this are joined. */
  maxSlitLength: number;
}

/**
 * Joining (搭梭). Along a slit, every `interval` rows the wefts of both
 * colours cross the boundary and wrap the same warp, binding the two sides
 * together. That row is no longer open, so a long slit becomes a chain of
 * short ones.
 *
 * For a slit run of rows [a, b), joins sit at rows a + k·interval for k ≥ 1,
 * a + k·interval < b. The first row stays open: a join needs open rows on
 * both sides to have anything to close.
 *
 * Returns a new slit mask (join rows cleared) and a join mask in the same
 * per-gap layout.
 */
export function applyJoins(
  slit: Uint8Array,
  warps: number,
  rows: number,
  opt: JoinOptions,
): { slit: Uint8Array; join: Uint8Array } {
  const gaps = warps - 1;
  const out = slit.slice();
  const join = new Uint8Array(slit.length);
  if (opt.mode === 'off' || gaps <= 0) return { slit: out, join };
  const step = Math.max(2, Math.floor(opt.interval));
  for (let w = 0; w < gaps; w++) {
    let start = -1;
    for (let r = 0; r <= rows; r++) {
      const on = r < rows && slit[r * gaps + w] === 1;
      if (on && start < 0) start = r;
      if (!on && start >= 0) {
        const len = r - start;
        if (opt.mode === 'all' || len > opt.maxSlitLength) {
          for (let j = start + step; j < r; j += step) {
            out[j * gaps + w] = 0;
            join[j * gaps + w] = 1;
          }
        }
        start = -1;
      }
    }
  }
  return { slit: out, join };
}

/** Write join bits and the Joined technique into the cells beside each join. */
export function applyJoinFlags(state: WeaveState, join: Uint8Array): void {
  const { warps, rows, flags } = state;
  const gaps = warps - 1;
  for (let i = 0; i < flags.length; i++) flags[i] &= ~(FLAG_JOIN_LEFT | FLAG_JOIN_RIGHT);
  for (let r = 0; r < rows; r++) {
    for (let w = 0; w < gaps; w++) {
      if (!join[r * gaps + w]) continue;
      const a = r * warps + w;
      flags[a] = (flags[a] & ~FLAG_TECHNIQUE_MASK) | FLAG_JOIN_RIGHT | Technique.Joined;
      flags[a + 1] = (flags[a + 1] & ~FLAG_TECHNIQUE_MASK) | FLAG_JOIN_LEFT | Technique.Joined;
    }
  }
}

export function countMask(m: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < m.length; i++) n += m[i];
  return n;
}
