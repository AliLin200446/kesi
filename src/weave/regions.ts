/**
 * Colour regions (4-connected, same colour) and the boundaries between them
 * (CONTRACT §3.2). Ids are dense and deterministic: regions are numbered in
 * scan order of their first cell (row 0 = bottom, left to right), boundaries
 * by (a, b).
 */
import type { Boundary, Region, Regions } from '../contracts';

export function computeRegions(cells: ArrayLike<number>, warps: number, rows: number): Regions {
  const n = warps * rows;
  if (cells.length !== n) throw new RangeError(`cells length ${cells.length} != ${warps}x${rows}`);
  const regionId = new Uint32Array(n).fill(0xffffffff);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < n; start++) {
    if (regionId[start] !== 0xffffffff) continue;
    const id = regions.length;
    const color = cells[start];
    let count = 0;
    let w0 = warps, r0 = rows, w1 = 0, r1 = 0;
    regionId[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const r = Math.floor(i / warps);
      const w = i - r * warps;
      count++;
      if (w < w0) w0 = w;
      if (w + 1 > w1) w1 = w + 1;
      if (r < r0) r0 = r;
      if (r + 1 > r1) r1 = r + 1;
      const visit = (j: number) => {
        if (regionId[j] === 0xffffffff && cells[j] === color) {
          regionId[j] = id;
          stack.push(j);
        }
      };
      if (w > 0) visit(i - 1);
      if (w + 1 < warps) visit(i + 1);
      if (r > 0) visit(i - warps);
      if (r + 1 < rows) visit(i + warps);
    }
    regions.push({ id, color, cellCount: count, bbox: [w0, r0, w1, r1] });
  }

  // Collect edges per region pair.
  const pairs = new Map<number, { v: number[]; h: number[] }>();
  const R = regions.length;
  const add = (x: number, y: number, vertical: boolean, edge: number) => {
    const a = Math.min(x, y);
    const b = Math.max(x, y);
    const key = a * R + b;
    let e = pairs.get(key);
    if (!e) pairs.set(key, (e = { v: [], h: [] }));
    (vertical ? e.v : e.h).push(edge);
  };
  for (let r = 0; r < rows; r++) {
    for (let w = 0; w < warps; w++) {
      const i = r * warps + w;
      if (w + 1 < warps && regionId[i] !== regionId[i + 1]) add(regionId[i], regionId[i + 1], true, r * (warps - 1) + w);
      if (r + 1 < rows && regionId[i] !== regionId[i + warps]) add(regionId[i], regionId[i + warps], false, i);
    }
  }
  const keys = [...pairs.keys()].sort((p, q) => p - q);
  const boundaries: Boundary[] = keys.map((key, id) => {
    const e = pairs.get(key)!;
    return {
      id,
      a: Math.floor(key / R),
      b: key % R,
      vEdges: Uint32Array.from(e.v),
      hEdges: Uint32Array.from(e.h),
    };
  });
  return { regionId, regions, boundaries };
}

const pairIndexCache = new WeakMap<Regions, Map<number, number>>();

/** Boundary id by region pair, built once per Regions (O(1) lookups). */
export function boundaryOf(reg: Regions, x: number, y: number): number {
  let m = pairIndexCache.get(reg);
  const R = reg.regions.length;
  if (!m) {
    m = new Map();
    for (const b of reg.boundaries) m.set(b.a * R + b.b, b.id);
    pairIndexCache.set(reg, m);
  }
  if (x === y) return -1;
  return m.get(Math.min(x, y) * R + Math.max(x, y)) ?? -1;
}

/** Boundary between the regions of two cells, or -1. */
export function boundaryBetween(reg: Regions, i: number, j: number): number {
  return boundaryOf(reg, reg.regionId[i], reg.regionId[j]);
}
