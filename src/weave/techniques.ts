/**
 * Phase 4 technique stages: 戗 (qiang, comb-tooth blending) and 勾 (outline).
 *
 * The rules themselves live in qiang.ts and outline.ts, written on branch
 * `phase4-qiang-outline`. Until that branch is merged, this file provides
 * identity stubs with the agreed signatures, so the pipeline, panel and HUD
 * can be built and tested now. At merge time, replace the two stub functions
 * with re-exports from './qiang' and './outline' and move the defaults to
 * craft-constants.ts.
 */
import { linearToLab, SRGB_TO_LINEAR_LUT } from './color';
import { FLAG_TECHNIQUE_MASK, Technique, type WeaveState } from './state';

export type QiangMode = 'off' | 'long' | 'short' | 'comb';

export interface QiangOptions {
  mode: QiangMode;
  /** Transition band width, warp pitches. */
  bandWidth: number;
  /** Base tooth length, warp pitches. */
  toothLength: number;
  /** Only colour pairs closer than this (ΔE, Lab) are blended. */
  maxDeltaE: number;
}

export interface OutlineOptions {
  enabled: boolean;
  width: 1 | 2;
  /** Boundaries at least this strong (ΔE, Lab) count as main contours. */
  minDeltaE: number;
}

/** STUB until merge: identity. Contract: see the Codex brief / qiang.ts. */
export function applyQiang(
  color: Uint8Array,
  _cellLab: Float32Array,
  _paletteLab: Float32Array,
  _warps: number,
  _rows: number,
  _cellAspect: number,
  _opt: QiangOptions,
): { color: Uint8Array; qiang: Uint8Array } {
  return { color: color.slice(), qiang: new Uint8Array(color.length) };
}

/** STUB until merge: identity. Contract: see the Codex brief / outline.ts. */
export function applyOutline(
  color: Uint8Array,
  _paletteLab: Float32Array,
  _warps: number,
  _rows: number,
  _opt: OutlineOptions,
): { color: Uint8Array; outline: Uint8Array } {
  return { color: color.slice(), outline: new Uint8Array(color.length) };
}

/** TEMP defaults until the constants block lands in craft-constants.ts. */
export const QIANG_DEFAULTS: QiangOptions = { mode: 'off', bandWidth: 8, toothLength: 4, maxDeltaE: 25 };
export const OUTLINE_DEFAULTS: OutlineOptions = { enabled: false, width: 1, minDeltaE: 30 };

/** Palette (sRGB bytes, 3 per entry) -> Lab floats. */
export function paletteToLab(palette: Uint8Array): Float32Array {
  const n = palette.length / 3;
  const out = new Float32Array(n * 3);
  const lut = SRGB_TO_LINEAR_LUT;
  for (let i = 0; i < n; i++) {
    linearToLab(lut[palette[i * 3]], lut[palette[i * 3 + 1]], lut[palette[i * 3 + 2]], out, i * 3);
  }
  return out;
}

/**
 * Record the technique of each cell from the stage masks. Later stages win:
 * an outline cell inside a qiang band is Outline. Joins (applied after
 * slits) override both.
 */
export function applyTechniqueFlags(state: WeaveState, qiang: Uint8Array, outline: Uint8Array): void {
  const f = state.flags;
  for (let i = 0; i < f.length; i++) {
    const t = outline[i] ? Technique.Outline : qiang[i] ? Technique.Qiang : Technique.Flat;
    f[i] = (f[i] & ~FLAG_TECHNIQUE_MASK) | t;
  }
}

export function countOnes(m: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < m.length; i++) n += m[i];
  return n;
}
