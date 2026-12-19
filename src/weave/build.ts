/** Pipeline: 画稿 -> grid -> palette -> Weave State with shuttle passes and slits. */
import { MAX_ROWS, MAX_WARPS } from './craft-constants';
import { applySlitFlags, computeSegments, detectSlits, planStats, type PlanStats } from './plan';
import { kmeansLab } from './quantize';
import { gridSize, resampleToLab, type RGBAImage } from './resample';
import { createState, type WeaveState } from './state';

export interface LoomParams {
  warps: number;
  rowRatio: number;
  paletteSize: number;
  slitMinRun: number;
  seed: number;
}

export interface BuildResult {
  state: WeaveState;
  slit: Uint8Array;
  stats: PlanStats;
  paletteCounts: Uint32Array;
  timings: Record<string, number>;
}

export function buildWeave(img: RGBAImage, p: LoomParams): BuildResult {
  const t0 = performance.now();
  const { warps, rows } = gridSize(img.width, img.height, p.warps, p.rowRatio, MAX_WARPS, MAX_ROWS);
  const lab = resampleToLab(img, warps, rows);
  const t1 = performance.now();
  const q = kmeansLab(lab, p.paletteSize, p.seed);
  const t2 = performance.now();
  const state = createState(warps, rows, 1 / p.rowRatio, q.palette, q.indices);
  const seg = computeSegments(state.color, warps, rows);
  state.segments = seg.segments;
  state.segmentIndex = seg.segmentIndex;
  const slit = detectSlits(state.color, warps, rows, p.slitMinRun);
  applySlitFlags(state, slit);
  const t3 = performance.now();
  return {
    state,
    slit,
    stats: planStats(state, slit),
    paletteCounts: q.counts,
    timings: { resample: t1 - t0, kmeans: t2 - t1, plan: t3 - t2 },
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
