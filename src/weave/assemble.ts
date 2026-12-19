/**
 * v2 pipeline from a Drawing and the user's technique assignments to the
 * WeaveState the renderer shows (SPEC §6.2). Phase 2 scope:
 *  - implemented: 勾 per boundary; slit / join per boundary (global switch
 *    plus per-boundary overrides, decision C4);
 *  - recorded but not woven yet: 掼, 结, the six 戗 (phase 3 rules). They are
 *    reported in `pending` so the UI can say so instead of pretending.
 */
import type { Assignments, BoundaryTechnique, Drawing, EdgeHandling, Regions } from '../contracts';
import type { BuildResult } from './build';
import { applyBoundaryOutlines } from './outline-boundary';
import { applyJoinFlags, applyJoins, applySlitFlags, computeSegments, countMask, detectSlits, planStats } from './plan';
import { boundaryOf, computeRegions } from './regions';
import { createState, FLAG_TECHNIQUE_MASK, Technique } from './state';

export interface DrawingBuild extends BuildResult {
  regions: Regions;
  /** Assignments that are recorded but whose rules arrive in phase 3. */
  pending: { regions: number[]; boundaries: number[] };
}

export interface AssembleOptions {
  slitMinRun: number;
}

export function emptyAssignments(defaultEdge: EdgeHandling = { kind: 'slit' }): Assignments {
  return { regions: new Map(), boundaries: new Map(), edges: new Map(), defaultEdge, seed: 1 };
}

export function buildFromDrawing(d: Drawing, a: Assignments, opt: AssembleOptions, regions?: Regions): DrawingBuild {
  const t0 = performance.now();
  const { warps, rows } = d;
  const reg = regions ?? computeRegions(d.cells, warps, rows);

  const outlines = new Map<number, Extract<BoundaryTechnique, { kind: 'outline' }>>();
  const pendingB: number[] = [];
  for (const [bid, list] of a.boundaries) {
    for (const t of list) {
      if (t.kind === 'outline') outlines.set(bid, t);
      else if (!pendingB.includes(bid)) pendingB.push(bid);
    }
  }
  const pendingR = [...a.regions].filter(([, t]) => t.kind !== 'flat').map(([id]) => id);

  const ol = applyBoundaryOutlines(d.cells, warps, rows, d.palette, reg, outlines);
  const state = createState(warps, rows, d.cellAspect, d.palette, ol.cells);
  for (let i = 0; i < ol.outline.length; i++) if (ol.outline[i]) state.flags[i] = (state.flags[i] & ~FLAG_TECHNIQUE_MASK) | Technique.Outline;

  const seg = computeSegments(state.color, warps, rows);
  state.segments = seg.segments;
  state.segmentIndex = seg.segmentIndex;
  const rawSlit = detectSlits(state.color, warps, rows, opt.slitMinRun);

  // Slit / join per boundary. A slit gap-cell between two ORIGINAL regions
  // belongs to their boundary. A slit inside one original region was made by
  // an outline: it belongs to the boundary that outline cell came from.
  const gaps = Math.max(0, warps - 1);
  const handlingAt = (k: number): EdgeHandling => {
    if (a.edges.size === 0) return a.defaultEdge;
    const r = Math.floor(k / gaps);
    const i = r * warps + (k - r * gaps);
    let bid = boundaryOf(reg, reg.regionId[i], reg.regionId[i + 1]);
    if (bid < 0) bid = ol.owner[i] >= 0 ? ol.owner[i] : ol.owner[i + 1];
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
  return {
    state,
    slit,
    join,
    joinCount: countMask(join),
    qiangCells: 0,
    qiangFallbackCells: 0,
    outlineCells: countMask(ol.outline),
    stats: planStats(state, slit),
    paletteCounts: counts,
    timings: { plan: performance.now() - t0 },
    regions: reg,
    pending: { regions: pendingR, boundaries: pendingB },
  };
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
