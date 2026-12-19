/**
 * Phase 4 technique stages: 戗 (qiang, comb-tooth blending) and 勾 (outline).
 * The rules live in qiang.ts and outline.ts (Codex, df3dbfd); this module
 * re-exports them and assembles the panel defaults from craft-constants.ts.
 */
import { linearToLab, SRGB_TO_LINEAR_LUT } from './color';
import {
  OUTLINE_MIN_DELTA_E_DEFAULT,
  OUTLINE_WIDTH_DEFAULT,
  QIANG_BAND_WIDTH_DEFAULT,
  QIANG_MAX_DELTA_E_DEFAULT,
  QIANG_TOOTH_LENGTH_DEFAULT,
} from './craft-constants';
import type { OutlineOptions } from './outline';
import type { QiangOptions } from './qiang';
import { FLAG_TECHNIQUE_MASK, Technique, type WeaveState } from './state';

export { applyQiang, type QiangMode, type QiangOptions } from './qiang';
export { applyOutline, type OutlineOptions } from './outline';

/** Off by default; dimensions from craft-constants (all TODO: verify there). */
export const QIANG_DEFAULTS: QiangOptions = {
  mode: 'off',
  bandWidth: QIANG_BAND_WIDTH_DEFAULT,
  toothLength: QIANG_TOOTH_LENGTH_DEFAULT,
  maxDeltaE: QIANG_MAX_DELTA_E_DEFAULT,
};
export const OUTLINE_DEFAULTS: OutlineOptions = {
  enabled: false,
  width: OUTLINE_WIDTH_DEFAULT,
  minDeltaE: OUTLINE_MIN_DELTA_E_DEFAULT,
};

/** Index of the palette entry with the lowest L* (ties: lower index). */
export function darkestIndex(paletteLab: Float32Array): number {
  let best = 0;
  for (let i = 1; i < paletteLab.length / 3; i++) if (paletteLab[i * 3] < paletteLab[best * 3]) best = i;
  return best;
}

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
