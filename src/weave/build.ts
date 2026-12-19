/**
 * Pipeline: 画稿 -> grid -> palette -> 戗 -> 勾 -> shuttle passes -> slits -> joins.
 * Techniques change colours first, so passes and slits are derived from
 * the cloth as actually woven. Qiang teeth split long slits into many short
 * ones (every tooth tip is a turn-back next to the other colour): the
 * longest slit gets shorter, the slit count usually goes up.
 */
import { MAX_ROWS, MAX_WARPS } from './craft-constants';
import {
  applyJoinFlags,
  applyJoins,
  applySlitFlags,
  computeSegments,
  countMask,
  detectSlits,
  planStats,
  type JoinMode,
  type PlanStats,
} from './plan';
import { kmeansLab } from './quantize';
import { gridSize, resampleToLab, type RGBAImage } from './resample';
import { createState, type WeaveState } from './state';
import {
  applyOutline,
  applyQiang,
  applyTechniqueFlags,
  countOnes,
  darkestIndex,
  paletteToLab,
  type OutlineOptions,
  type QiangOptions,
} from './techniques';

export interface LoomParams {
  warps: number;
  rowRatio: number;
  paletteSize: number;
  slitMinRun: number;
  seed: number;
  joinMode: JoinMode;
  joinInterval: number;
  maxSlitLength: number;
  qiang: QiangOptions;
  outline: OutlineOptions;
}

export interface BuildResult {
  state: WeaveState;
  /** Open slits after joining. */
  slit: Uint8Array;
  join: Uint8Array;
  joinCount: number;
  qiangCells: number;
  /** Cells where qiang was requested but the band could not hold a full period (left flat). */
  qiangFallbackCells: number;
  outlineCells: number;
  stats: PlanStats;
  paletteCounts: Uint32Array;
  timings: Record<string, number>;
}

// Quantisation depends only on the image and the loom; technique changes
// (slits, joins) reuse it instead of re-running k-means.
let qCache: {
  key: string;
  img: RGBAImage;
  /** Pre-quantisation Lab per cell: qiang needs the continuous blend ratio. */
  lab: Float32Array;
  paletteLab: Float32Array;
  q: ReturnType<typeof kmeansLab>;
} | null = null;

export function buildWeave(img: RGBAImage, p: LoomParams): BuildResult {
  const t0 = performance.now();
  const { warps, rows } = gridSize(img.width, img.height, p.warps, p.rowRatio, MAX_WARPS, MAX_ROWS);
  const key = [warps, rows, p.paletteSize, p.seed].join('/');
  let resampleMs = 0;
  let kmeansMs = 0;
  if (!qCache || qCache.key !== key || qCache.img !== img) {
    const lab = resampleToLab(img, warps, rows);
    const t1 = performance.now();
    resampleMs = t1 - t0;
    const q = kmeansLab(lab, p.paletteSize, p.seed);
    qCache = { key, img, lab, paletteLab: paletteToLab(q.palette), q };
    kmeansMs = performance.now() - t1;
  }
  const q = qCache.q;
  const t2 = performance.now();
  const cellAspect = 1 / p.rowRatio;
  const qi = applyQiang(q.indices, qCache.lab, qCache.paletteLab, warps, rows, cellAspect, p.qiang);
  // Outlines follow the ORIGINAL contours (outline.ts contract), not the
  // qiang teeth; the mask is then laid over the qiang result in the darkest thread.
  const ol = applyOutline(q.indices, qCache.paletteLab, warps, rows, p.outline);
  const woven = qi.color;
  const dark = darkestIndex(qCache.paletteLab);
  for (let i = 0; i < woven.length; i++) if (ol.outline[i]) woven[i] = dark;
  const state = createState(warps, rows, cellAspect, q.palette, woven);
  applyTechniqueFlags(state, qi.qiang, ol.outline);
  const seg = computeSegments(state.color, warps, rows);
  state.segments = seg.segments;
  state.segmentIndex = seg.segmentIndex;
  // v1 image path (kept for its tests): slit flags still filtered by
  // slitMinRun as in v1. The app uses buildFromDrawing (assemble.ts), where
  // every row is a physical slit (CONTRACT 2.1.0).
  const rawSlit = detectSlits(state.color, warps, rows, p.slitMinRun);
  const { slit, join } = applyJoins(rawSlit, warps, rows, {
    mode: p.joinMode,
    interval: p.joinInterval,
    maxSlitLength: p.maxSlitLength,
  });
  applySlitFlags(state, slit);
  applyJoinFlags(state, join);
  const t3 = performance.now();
  return {
    state,
    slit,
    join,
    joinCount: countMask(join),
    qiangCells: countOnes(qi.qiang),
    qiangFallbackCells: countOnes(qi.fallback),
    outlineCells: countOnes(ol.outline),
    stats: planStats(state, slit),
    paletteCounts: colourCounts(state.color, state.paletteSize),
    timings: { resample: resampleMs, kmeans: kmeansMs, plan: t3 - t2 },
  };
}

/** Pack the state into the RGBA8UI layout of CONTRACT §5.2: R colour, G flags, B segment mod 256, A cellState. */
export function packStateTexture(s: WeaveState, out?: Uint8Array): Uint8Array {
  const n = s.warps * s.rows;
  const tex = out && out.length === n * 4 ? out : new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    tex[i * 4] = s.color[i];
    tex[i * 4 + 1] = s.flags[i];
    tex[i * 4 + 2] = s.segmentIndex[i] & 255;
    tex[i * 4 + 3] = s.cellState[i];
  }
  return tex;
}

/** Cells per palette entry in the woven cloth (after techniques). */
function colourCounts(color: Uint8Array, n: number): Uint32Array {
  const c = new Uint32Array(n);
  for (let i = 0; i < color.length; i++) c[color[i]]++;
  return c;
}
