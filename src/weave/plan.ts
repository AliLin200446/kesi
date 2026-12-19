/**
 * Weaving plan: derive shuttle passes and slits from the colour grid.
 * Pure functions over typed arrays so they can be unit tested on tiny grids.
 */
import {
  FLAG_SLIT_LEFT,
  FLAG_SLIT_RIGHT,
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
