/** Pipeline: 画稿 -> grid -> palette -> Weave State with shuttle passes and slits. */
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

export interface LoomParams {
  warps: number;
  rowRatio: number;
  paletteSize: number;
  slitMinRun: number;
  seed: number;
  joinMode: JoinMode;
  joinInterval: number;
  maxSlitLength: number;
}

export interface BuildResult {
  state: WeaveState;
  /** Open slits after joining. */
  slit: Uint8Array;
  join: Uint8Array;
  joinCount: number;
  stats: PlanStats;
  paletteCounts: Uint32Array;
  timings: Record<string, number>;
}

// Quantisation depends only on the image and the loom; technique changes
// (slits, joins) reuse it instead of re-running k-means.
let qCache: { key: string; img: RGBAImage; warps: number; rows: number; q: ReturnType<typeof kmeansLab> } | null = null;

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
    qCache = { key, img, warps, rows, q: kmeansLab(lab, p.paletteSize, p.seed) };
    kmeansMs = performance.now() - t1;
  }
  const q = qCache.q;
  const t2 = performance.now();
  const state = createState(warps, rows, 1 / p.rowRatio, q.palette, q.indices.slice());
  const seg = computeSegments(state.color, warps, rows);
  state.segments = seg.segments;
  state.segmentIndex = seg.segmentIndex;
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
    stats: planStats(state, slit),
    paletteCounts: q.counts,
    timings: { resample: resampleMs, kmeans: kmeansMs, plan: t3 - t2 },
  };
}

/** Pack the state into the RGBA8 texture layout (see README). */
export function packStateTexture(s: WeaveState, out?: Uint8Array): Uint8Array {
  const n = s.warps * s.rows;
  const tex = out && out.length === n * 4 ? out : new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    tex[i * 4] = s.color[i];
    tex[i * 4 + 1] = s.flags[i];
    tex[i * 4 + 2] = s.segmentIndex[i] & 255;
    tex[i * 4 + 3] = s.woven[i] ? 255 : 0;
  }
  return tex;
}
