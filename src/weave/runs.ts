/**
 * Thread runs (梭子段, CONTRACT §4.3): vertically continuous lengths of one
 * colour, one shuttle climbing row by row.
 *
 * Between rows r−1 and r, same-coloured segments that overlap horizontally
 * are paired: by overlap width (largest first), then upper segment left,
 * then lower segment left, greedily one-to-one. A paired upper segment
 * continues the lower segment's run; an unpaired one starts a new run.
 */
import type { Segment } from './state';

export interface Runs {
  /** Run id of every segment, indexed by global segment id. */
  runOf: Uint32Array;
  /** Global id of a row's first segment; length rows + 1. */
  rowStart: Uint32Array;
  /** Next segment (global id) of the same run in the row above, or -1. */
  next: Int32Array;
  /** Per run: first row, row past the end, colour, first segment (global id). */
  r0: Uint32Array;
  r1: Uint32Array;
  color: Uint8Array;
  first: Uint32Array;
  count: number;
}

export function segmentOffsets(segments: Segment[][]): Uint32Array {
  const rowStart = new Uint32Array(segments.length + 1);
  for (let r = 0; r < segments.length; r++) rowStart[r + 1] = rowStart[r] + segments[r].length;
  return rowStart;
}

export function computeRuns(segments: Segment[][]): Runs {
  const rows = segments.length;
  const rowStart = segmentOffsets(segments);
  const total = rowStart[rows];
  const runOf = new Uint32Array(total);
  const next = new Int32Array(total).fill(-1);
  const r0: number[] = [], r1: number[] = [], color: number[] = [], first: number[] = [];
  const newRun = (gid: number, r: number, c: number) => {
    runOf[gid] = r0.length;
    r0.push(r);
    r1.push(r + 1);
    color.push(c);
    first.push(gid);
  };
  segments[0]?.forEach((s, k) => newRun(k, 0, s.color));
  for (let r = 1; r < rows; r++) {
    const lo = segments[r - 1], up = segments[r];
    const pairs: { w: number; u: number; l: number }[] = [];
    // Two-pointer sweep over the overlapping pairs.
    let i = 0;
    for (let u = 0; u < up.length; u++) {
      while (i < lo.length && lo[i].end <= up[u].start) i++;
      for (let l = i; l < lo.length && lo[l].start < up[u].end; l++) {
        if (lo[l].color !== up[u].color) continue;
        const w = Math.min(lo[l].end, up[u].end) - Math.max(lo[l].start, up[u].start);
        if (w > 0) pairs.push({ w, u, l });
      }
    }
    pairs.sort((a, b) => b.w - a.w || up[a.u].start - up[b.u].start || lo[a.l].start - lo[b.l].start);
    const usedU = new Uint8Array(up.length), usedL = new Uint8Array(lo.length);
    for (const p of pairs) {
      if (usedU[p.u] || usedL[p.l]) continue;
      usedU[p.u] = usedL[p.l] = 1;
      const gl = rowStart[r - 1] + p.l, gu = rowStart[r] + p.u;
      runOf[gu] = runOf[gl];
      next[gl] = gu;
      r1[runOf[gl]] = r + 1;
    }
    for (let u = 0; u < up.length; u++) if (!usedU[u]) newRun(rowStart[r] + u, r, up[u].color);
  }
  return {
    runOf,
    rowStart,
    next,
    r0: Uint32Array.from(r0),
    r1: Uint32Array.from(r1),
    color: Uint8Array.from(color),
    first: Uint32Array.from(first),
    count: r0.length,
  };
}
