/**
 * 掼: stepped shading inward from a region's boundary (kesi-reference §3,
 * reference V5 掼缂). Every cell of the region gets the distance d from its
 * centre to the nearest selected boundary edge, in warp pitches (a row is
 * cellAspect pitches tall). Level k covers k·w ≤ d < (k+1)·w; the innermost
 * level runs on to the region's centre. Each level is a flat block of one
 * colour, so every level change is a real colour boundary with its own short
 * slits, as the reference shows.
 *
 * Distance: Dijkstra over the 8-neighbour grid with steps 1 (across),
 * cellAspect (up/down) and √(1 + aspect²) (diagonal), seeded with the half
 * step from each boundary-adjacent cell to the edge. This approximates the
 * Euclidean distance; levels follow the contour in grid steps, not circles.
 *
 * Direction bias (CONTRACT §3.3 `bias`) is not modelled yet: V5's uneven band
 * widths may show light direction (TODO: verify), so all sides are equal.
 */
import type { Regions, RegionTechnique } from '../contracts';

type Guan = Extract<RegionTechnique, { kind: 'guan' }>;

/** Distance (warp pitches) from each cell of `region` to the selected boundaries; Infinity elsewhere. */
export function distanceToBoundaries(
  reg: Regions,
  warps: number,
  rows: number,
  cellAspect: number,
  region: number,
  from: number[] | 'all',
): Float64Array {
  const n = warps * rows;
  const d = new Float64Array(n).fill(Infinity);
  const allowed = from === 'all' ? null : new Set(from);
  // Which neighbouring regions count: those across a selected boundary.
  const across = new Set<number>();
  for (const b of reg.boundaries) {
    if (b.a !== region && b.b !== region) continue;
    if (allowed && !allowed.has(b.id)) continue;
    across.add(b.a === region ? b.b : b.a);
  }
  const heap = new MinHeap();
  const seed = (i: number, v: number) => {
    if (v < d[i]) {
      d[i] = v;
      heap.push(v, i);
    }
  };
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) {
      const i = r * warps + w;
      if (reg.regionId[i] !== region) continue;
      const touches = (j: number) => across.has(reg.regionId[j]);
      if ((w > 0 && touches(i - 1)) || (w + 1 < warps && touches(i + 1))) seed(i, 0.5);
      if ((r > 0 && touches(i - warps)) || (r + 1 < rows && touches(i + warps))) seed(i, 0.5 * cellAspect);
    }
  const diag = Math.hypot(1, cellAspect);
  const steps: [number, number, number][] = [
    [1, 0, 1], [-1, 0, 1], [0, 1, cellAspect], [0, -1, cellAspect],
    [1, 1, diag], [-1, 1, diag], [1, -1, diag], [-1, -1, diag],
  ];
  while (heap.size) {
    const [v, i] = heap.pop();
    if (v > d[i]) continue;
    const r = Math.floor(i / warps);
    const w = i - r * warps;
    for (const [dw, dr, c] of steps) {
      const ww = w + dw, rr = r + dr;
      if (ww < 0 || rr < 0 || ww >= warps || rr >= rows) continue;
      const j = rr * warps + ww;
      if (reg.regionId[j] !== region) continue;
      if (v + c < d[j]) {
        d[j] = v + c;
        heap.push(v + c, j);
      }
    }
  }
  return d;
}

/** Apply 掼 to `region` in place on `cells`; marks `level[i]` (0 = outermost) and returns the cells changed. */
export function applyGuan(
  cells: Uint8Array,
  reg: Regions,
  warps: number,
  rows: number,
  cellAspect: number,
  region: number,
  t: Guan,
  level?: Int8Array,
): number {
  if (t.colors.length === 0) return 0;
  // A horizontal edge's nearest cell is 0.5·cellAspect away; a narrower step
  // would skip level 0 there, so the step is at least that.
  const w = Math.max(t.stepWidth, 0.5 * cellAspect + 1e-6);
  const d = distanceToBoundaries(reg, warps, rows, cellAspect, region, t.from);
  const last = t.colors.length - 1;
  let changed = 0;
  for (let i = 0; i < cells.length; i++) {
    if (reg.regionId[i] !== region) continue;
    // A region with no selected boundary (e.g. the whole canvas) takes the innermost colour.
    const k = Number.isFinite(d[i]) ? Math.min(last, Math.floor(d[i] / w)) : last;
    if (cells[i] !== t.colors[k]) changed++;
    cells[i] = t.colors[k];
    if (level) level[i] = k;
  }
  return changed;
}

class MinHeap {
  private v: number[] = [];
  private i: number[] = [];
  get size(): number {
    return this.v.length;
  }
  push(v: number, i: number): void {
    const a = this.v, b = this.i;
    let k = a.length;
    a.push(v);
    b.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (a[p] <= a[k]) break;
      [a[p], a[k]] = [a[k], a[p]];
      [b[p], b[k]] = [b[k], b[p]];
      k = p;
    }
  }
  pop(): [number, number] {
    const a = this.v, b = this.i;
    const top: [number, number] = [a[0], b[0]];
    const lv = a.pop()!, li = b.pop()!;
    if (a.length) {
      a[0] = lv;
      b[0] = li;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < a.length && a[l] < a[m]) m = l;
        if (r < a.length && a[r] < a[m]) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k], a[m]];
        [b[m], b[k]] = [b[k], b[m]];
        k = m;
      }
    }
    return top;
  }
}

/**
 * Default 掼 colours when 掼 is first applied: `levels` palette threads from
 * the outside colour towards the region colour. Level k aims at the Lab
 * point (k + 1) / levels of the way from `outside` to `inside` and takes the
 * nearest palette thread (never `outside` itself); the innermost level is
 * the region colour. Repeats are dropped, so a sparse palette gives fewer
 * levels. The user then picks the threads (decision C2).
 */
export function guanDefaultColors(paletteLab: Float32Array, outside: number, inside: number, levels: number): number[] {
  const n = paletteLab.length / 3;
  const out: number[] = [];
  for (let k = 0; k < levels - 1; k++) {
    const f = (k + 1) / levels;
    const target = [0, 1, 2].map((c) => paletteLab[outside * 3 + c] * (1 - f) + paletteLab[inside * 3 + c] * f);
    let best = inside, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (i === outside) continue;
      const dd = (paletteLab[i * 3] - target[0]) ** 2 + (paletteLab[i * 3 + 1] - target[1]) ** 2 + (paletteLab[i * 3 + 2] - target[2]) ** 2;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    if (out[out.length - 1] !== best) out.push(best);
  }
  if (out[out.length - 1] !== inside) out.push(inside);
  return out;
}
