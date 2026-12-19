/**
 * Resample an RGBA image onto the warp × row grid with an area (box) filter
 * in linear light. Output row 0 is the BOTTOM of the image, matching the
 * weaving order.
 */
import { linearToLab, SRGB_TO_LINEAR_LUT } from './color';

export interface RGBAImage {
  width: number;
  height: number;
  /** sRGB bytes, RGBA, top row first. */
  data: Uint8ClampedArray | Uint8Array;
}

/** Overlap weights of source pixels covering [a, b) on a 1D axis. */
function spans(srcLen: number, dstLen: number): { start: number; weights: Float32Array }[] {
  const out: { start: number; weights: Float32Array }[] = [];
  const scale = srcLen / dstLen;
  for (let i = 0; i < dstLen; i++) {
    const a = i * scale;
    const b = (i + 1) * scale;
    const s = Math.floor(a);
    const e = Math.min(srcLen, Math.ceil(b));
    const w = new Float32Array(e - s);
    for (let p = s; p < e; p++) w[p - s] = Math.min(b, p + 1) - Math.max(a, p);
    out.push({ start: s, weights: w });
  }
  return out;
}

/** Returns Lab triples per cell (row-major, row 0 = bottom). */
export function resampleToLab(img: RGBAImage, warps: number, rows: number): Float32Array {
  const xs = spans(img.width, warps);
  const ys = spans(img.height, rows);
  const lab = new Float32Array(warps * rows * 3);
  const lut = SRGB_TO_LINEAR_LUT;
  for (let r = 0; r < rows; r++) {
    // Grid row r counts from the bottom; image row 0 is the top.
    const ySpan = ys[rows - 1 - r];
    for (let w = 0; w < warps; w++) {
      const xSpan = xs[w];
      let R = 0;
      let G = 0;
      let B = 0;
      let W = 0;
      for (let j = 0; j < ySpan.weights.length; j++) {
        const wy = ySpan.weights[j];
        const rowBase = (ySpan.start + j) * img.width;
        for (let i = 0; i < xSpan.weights.length; i++) {
          const wt = wy * xSpan.weights[i];
          const p = (rowBase + xSpan.start + i) * 4;
          R += lut[img.data[p]] * wt;
          G += lut[img.data[p + 1]] * wt;
          B += lut[img.data[p + 2]] * wt;
          W += wt;
        }
      }
      linearToLab(R / W, G / W, B / W, lab, (r * warps + w) * 3);
    }
  }
  return lab;
}

/** Grid size from the brief: rows = warps × aspect × rowRatio, clamped. */
export function gridSize(
  imgW: number,
  imgH: number,
  warps: number,
  rowRatio: number,
  maxWarps: number,
  maxRows: number,
): { warps: number; rows: number } {
  let wv = Math.max(2, Math.min(maxWarps, Math.round(warps)));
  let rv = Math.max(1, Math.round(wv * (imgH / imgW) * rowRatio));
  if (rv > maxRows) {
    // Keep the image's proportions: shrink the warp count instead of cropping.
    wv = Math.max(2, Math.floor(maxRows / ((imgH / imgW) * rowRatio)));
    rv = Math.min(maxRows, Math.round(wv * (imgH / imgW) * rowRatio));
  }
  return { warps: wv, rows: rv };
}
