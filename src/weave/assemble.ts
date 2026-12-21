/**
 * v2 pipeline from a Drawing and the user's technique assignments to the
 * WeaveState the renderer shows (SPEC §6.2):
 *   region techniques (掼) → boundary 戗 → 勾 on top → segments → slits
 *   (every row counts) → joins per boundary.
 * Priority 勾 > 戗 > 掼 > 平缂 follows from that order.
 *  - woven: 勾, 掼, 长短戗, 木梳戗, 凤尾戗; slit / join per boundary.
 *  - not woven yet (SPEC §11.1): 结, 包心戗, 虚实戗, 合花戗. The contract
 *    can still record them (listed in `pending`); the ② guide does not offer them.
 */
import type { Assignments, BoundaryTechnique, Drawing, EdgeHandling, Regions } from '../contracts';
import type { BuildResult } from './build';
import { applyGuan } from './guan';
import { applyBoundaryOutlines } from './outline-boundary';
import { applyJoinFlags, applyJoins, applySlitFlags, computeSegments, countMask, detectSlits, planStats } from './plan';
import { placeTeeth, qiangToothRequests, type BoundaryQiang, type ToothRequest } from './qiang-boundary';
import { boundaryOf, computeRegions } from './regions';
import { createState, FLAG_TECHNIQUE_MASK, Technique } from './state';
import { paletteToLab } from './techniques';

/** Per-cell technique, TechLayer R codes (CONTRACT §5.2). */
export const TECH_FLAT = 0;
export const TECH_OUTLINE = 1;
export const TECH_QIANG = 2;
export const TECH_GUAN = 4;

/** Counts as defined in SPEC §6.6 / CONTRACT §4.5 (the part phase 3 can compute). */
export interface DrawingCounts {
  /** 引纬次数: one-way passes = segments × 2. */
  picks: number;
  segments: number;
  /** Distinct slits at least slitMinRun rows long. */
  slits: number;
  /** All slit gap-cells (not filtered by slitMinRun). */
  slitCells: number;
  longestSlit: number;
  joins: number;
  colours: number;
  outlineCells: number;
  qiangCells: number;
  qiangFallback: number;
  guanCells: number;
  /** 戗 boundaries with no vertical edge (teeth run along the weft, so none can leave them). */
  qiangNoTeeth: number[];
}

export interface DrawingBuild extends BuildResult {
  regions: Regions;
  /** Assignments recorded but not woven yet. */
  pending: { regions: number[]; boundaries: number[] };
  /** TechLayer R per cell: which technique produced the cell's colour. */
  techKind: Uint8Array;
  counts: DrawingCounts;
}

export interface AssembleOptions {
  /** Shortest slit that is counted (SPEC §6.3). Light passes through every slit cell regardless. */
  slitMinRun: number;
}

export const WOVEN_QIANG: ReadonlySet<string> = new Set(['changduan', 'mushu', 'fengwei']);

export function emptyAssignments(defaultEdge: EdgeHandling = { kind: 'slit' }): Assignments {
  return { regions: new Map(), boundaries: new Map(), edges: new Map(), defaultEdge, seed: 1 };
}

export function buildFromDrawing(d: Drawing, a: Assignments, opt: AssembleOptions, regions?: Regions): DrawingBuild {
  const t0 = performance.now();
  const { warps, rows } = d;
  const reg = regions ?? computeRegions(d.cells, warps, rows);

  const n = warps * rows;
  const cells = d.cells.slice();
  const techKind = new Uint8Array(n);
  const owner = new Int32Array(n).fill(-1);
  const pendingR: number[] = [];
  const pendingB: number[] = [];

  // 1. Region techniques.
  let guanCells = 0;
  for (const [rid, t] of a.regions) {
    if (!reg.regions[rid]) continue;
    if (t.kind === 'guan') {
      applyGuan(cells, reg, warps, rows, d.cellAspect, rid, t);
      for (let i = 0; i < n; i++) if (reg.regionId[i] === rid) techKind[i] = TECH_GUAN;
      guanCells += reg.regions[rid].cellCount;
    } else if (t.kind !== 'flat') pendingR.push(rid);
  }

  // 2. Boundary 戗, teeth coloured from the grid after step 1.
  const lab = paletteToLab(d.palette);
  const L = (c: number) => lab[c * 3];
  const base = cells.slice();
  const teeth: ToothRequest[] = [];
  const qiangNoTeeth: number[] = [];
  const outlines = new Map<number, Extract<BoundaryTechnique, { kind: 'outline' }>>();
  for (const [bid, list] of a.boundaries) {
    if (!reg.boundaries[bid]) continue;
    for (const t of list) {
      if (t.kind === 'outline') outlines.set(bid, t);
      else if (WOVEN_QIANG.has(t.sub)) {
        const q = qiangToothRequests(reg, warps, rows, L, bid, t as BoundaryQiang, a.seed);
        teeth.push(...q.requests);
        if (!q.hasVerticalEdge) qiangNoTeeth.push(bid);
      } else if (!pendingB.includes(bid)) pendingB.push(bid);
    }
  }

  // Teeth from all boundaries share each target run (see qiang-boundary.ts).
  const qiangFallback = placeTeeth(teeth, base, cells, reg, warps, techKind, owner).fallback;

  // 3. 勾 on top.
  const ol = applyBoundaryOutlines(cells, warps, rows, d.palette, reg, outlines);
  for (let i = 0; i < n; i++)
    if (ol.outline[i]) {
      techKind[i] = TECH_OUTLINE;
      owner[i] = ol.owner[i];
    }
  const state = createState(warps, rows, d.cellAspect, d.palette, ol.cells);
  for (let i = 0; i < n; i++) if (ol.outline[i]) state.flags[i] = (state.flags[i] & ~FLAG_TECHNIQUE_MASK) | Technique.Outline;

  const seg = computeSegments(state.color, warps, rows);
  state.segments = seg.segments;
  state.segmentIndex = seg.segmentIndex;
  // Every row in which a gap is a colour boundary is a physical slit (SPEC
  // §6.3): staircase steps, 掼 level changes and 戗 tooth tips included.
  const rawSlit = detectSlits(state.color, warps, rows, 1);

  // Slit / join per boundary. A slit gap-cell between two ORIGINAL regions
  // belongs to their boundary. A slit inside one original region was made by
  // a 戗 tooth or a 勾 stroke: it belongs to that cell's boundary (`owner`).
  // Level changes inside a 掼 region have no boundary and use the default.
  const gaps = Math.max(0, warps - 1);
  const handlingAt = (k: number): EdgeHandling => {
    if (a.edges.size === 0) return a.defaultEdge;
    const r = Math.floor(k / gaps);
    const i = r * warps + (k - r * gaps);
    let bid = boundaryOf(reg, reg.regionId[i], reg.regionId[i + 1]);
    if (bid < 0) bid = owner[i] >= 0 ? owner[i] : owner[i + 1];
    return (bid >= 0 && a.edges.get(bid)) || a.defaultEdge;
  };
  const variants = new Map<string, { slit: Uint8Array; join: Uint8Array }>();
  const slit = new Uint8Array(rawSlit.length);
  const join = new Uint8Array(rawSlit.length);
  for (let k = 0; k < rawSlit.length; k++) {
    if (!rawSlit[k]) continue;
    const h = handlingAt(k);
    if (h.kind === 'slit') {
      slit[k] = 1;
      continue;
    }
    const key = `${h.interval}/${h.minLength ?? 0}`;
    let v = variants.get(key);
    if (!v) {
      // CONTRACT §3.3: slits with length >= minLength are joined;
      // applyJoins joins length > maxSlitLength.
      v = applyJoins(rawSlit, warps, rows, {
        mode: h.minLength ? 'threshold' : 'all',
        interval: h.interval,
        maxSlitLength: (h.minLength ?? 1) - 1,
      });
      variants.set(key, v);
    }
    slit[k] = v.slit[k];
    join[k] = v.join[k];
  }
  applySlitFlags(state, slit);
  applyJoinFlags(state, join);

  const counts = new Uint32Array(state.paletteSize);
  for (let i = 0; i < state.color.length; i++) counts[state.color[i]]++;
  const stats = planStats(state, slit);
  const qiangCells = countKind(techKind, TECH_QIANG);
  const outlineCells = countMask(ol.outline);
  let segments = 0;
  for (const row of state.segments) segments += row.length;
  const joinCount = countMask(join);
  return {
    state,
    slit,
    join,
    joinCount,
    qiangCells,
    qiangFallbackCells: qiangFallback,
    outlineCells,
    stats,
    paletteCounts: counts,
    timings: { plan: performance.now() - t0 },
    regions: reg,
    pending: { regions: pendingR, boundaries: pendingB },
    techKind,
    counts: {
      picks: segments * 2,
      segments,
      slits: stats.slitLengths.filter((len) => len >= opt.slitMinRun).length,
      slitCells: stats.slitCells,
      longestSlit: stats.slitLengths.reduce((m, len) => Math.max(m, len), 0),
      joins: joinCount,
      colours: counts.reduce((m, c) => m + (c > 0 ? 1 : 0), 0),
      outlineCells,
      qiangCells,
      qiangFallback,
      guanCells,
      qiangNoTeeth,
    },
  };
}

function countKind(kind: Uint8Array, k: number): number {
  let c = 0;
  for (const v of kind) if (v === k) c++;
  return c;
}

/**
 * Keep technique assignments attached to "the same" regions after the
 * drawing is edited. An old region maps to the new region of the same colour
 * that shares the most cells with it (cells keep their position on the
 * loom). A boundary follows its two regions. When two old regions merge,
 * the lower old id keeps its assignment and the other counts as dropped. Assignments whose regions
 * vanished are dropped; the count is returned so the UI can say so.
 */
export function remapAssignments(a: Assignments, before: Regions, after: Regions): { assignments: Assignments; dropped: number } {
  const overlap = new Map<number, Map<number, number>>();
  for (let i = 0; i < before.regionId.length; i++) {
    const o = before.regionId[i];
    const n = after.regionId[i];
    if (before.regions[o].color !== after.regions[n].color) continue;
    let m = overlap.get(o);
    if (!m) overlap.set(o, (m = new Map()));
    m.set(n, (m.get(n) ?? 0) + 1);
  }
  const regionMap = new Map<number, number>();
  for (const [o, m] of overlap) {
    let best = -1, bestN = 0;
    for (const [n, c] of m) if (c > bestN || (c === bestN && n < best)) { best = n; bestN = c; }
    regionMap.set(o, best);
  }
  const boundaryMap = new Map<number, number>();
  for (const b of before.boundaries) {
    const x = regionMap.get(b.a);
    const y = regionMap.get(b.b);
    if (x === undefined || y === undefined) continue;
    const nb = boundaryOf(after, x, y);
    if (nb >= 0) boundaryMap.set(b.id, nb);
  }
  let dropped = 0;
  // Two old regions (or boundaries) merged into one: keep the assignment of
  // the lower old id, drop and count the rest.
  const move = <T>(src: Map<number, T>, map: Map<number, number>): Map<number, T> => {
    const out = new Map<number, T>();
    for (const k of [...src.keys()].sort((p, q) => p - q)) {
      const nk = map.get(k);
      if (nk === undefined || out.has(nk)) dropped++;
      else out.set(nk, src.get(k)!);
    }
    return out;
  };
  return {
    assignments: {
      regions: move(a.regions, regionMap),
      boundaries: move(a.boundaries, boundaryMap),
      edges: move(a.edges, boundaryMap),
      defaultEdge: a.defaultEdge,
      seed: a.seed,
    },
    dropped,
  };
}
