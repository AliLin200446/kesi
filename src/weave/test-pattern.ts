/**
 * Procedural default 画稿 (design drawing). Original, generated in code; no
 * external image. Built to exercise every rule of the weave:
 *   - framed border: long vertical edges (slits) and horizontal edges (none)
 *   - straight stem: a narrow vertical band, two long slits
 *   - sky: vertical gradient -> horizontal colour bands (no slits)
 *   - ground: horizontal gradient -> vertical boundaries (戗 candidate)
 *   - petals: radial two-tone gradient between close colours (戗 candidate)
 *   - mountains and sun: diagonal and curved edges (stepped, short runs)
 */
import { linearToSrgb, srgbToLinear } from './color';
import type { RGBAImage } from './resample';

type RGB = [number, number, number];

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const C = {
  skyTop: hex('#1d2a52'),
  skyMid: hex('#6f7fb0'),
  skyLow: hex('#f0c9a0'),
  sun: hex('#f6e2a8'),
  mountain: hex('#56628a'),
  groundL: hex('#203a1c'),
  groundR: hex('#b0b456'),
  stem: hex('#3d6b35'),
  leafA: hex('#6aa152'),
  leafB: hex('#2f5a2a'),
  petalIn: hex('#fbe0e2'),
  petalOut: hex('#9c1a2e'),
  center: hex('#e9b23a'),
  ring: hex('#7a3f17'),
  frame: hex('#1a2340'),
  gold: hex('#c9a24a'),
};

/** x in [0, aspect], y in [0, 1], y down. Returns sRGB 0..1. */
function scene(x: number, y: number, aspect: number): RGB {
  // Border frame.
  const edge = Math.min(x, aspect - x, y, 1 - y);
  if (edge < 0.035) return C.frame;
  if (edge < 0.043) return C.gold;

  // Sky.
  const horizon = 0.76;
  const t = clamp01(y / horizon);
  let col: RGB = t < 0.55 ? mix(C.skyTop, C.skyMid, t / 0.55) : mix(C.skyMid, C.skyLow, (t - 0.55) / 0.45);

  // Sun.
  const sx = x - aspect * 0.8;
  const sy = y - 0.2;
  if (sx * sx + sy * sy < 0.075 * 0.075) col = C.sun;

  // Mountains: union of triangular peaks.
  const peaks: [number, number][] = [
    [aspect * 0.1, 0.58],
    [aspect * 0.62, 0.52],
    [aspect * 0.76, 0.57],
  ];
  let ridge = Infinity;
  for (const [px, py] of peaks) ridge = Math.min(ridge, py + 0.9 * Math.abs(x - px));
  if (y > ridge && y < horizon) col = C.mountain;

  // Ground: horizontal gradient.
  if (y >= horizon) col = mix(C.groundL, C.groundR, clamp01((x - 0.04) / (aspect - 0.08)));

  const fx = aspect * 0.36;
  const fy = 0.4;

  // Leaves: rotated ellipses with a gradient along the long axis.
  const leaf = (cx: number, cy: number, rot: number, a: number, b: number) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const u = (x - cx) * c + (y - cy) * s;
    const v = -(x - cx) * s + (y - cy) * c;
    if ((u * u) / (a * a) + (v * v) / (b * b) < 1) col = mix(C.leafA, C.leafB, clamp01(0.5 + u / (2 * a)));
  };
  leaf(fx + 0.09, 0.66, -0.5, 0.11, 0.035);
  leaf(fx - 0.08, 0.74, 0.45, 0.1, 0.032);

  // Stem: straight vertical band.
  if (Math.abs(x - fx) < 0.009 && y > fy && y < 0.96) col = C.stem;

  // Petals: six-lobed polar curve with a radial two-tone gradient.
  const dx = x - fx;
  const dy = y - fy;
  const d = Math.hypot(dx, dy);
  const th = Math.atan2(dy, dx);
  const R = 0.2 * (0.45 + 0.55 * Math.pow(Math.abs(Math.cos(3 * th)), 0.7));
  if (d < R) col = mix(C.petalIn, C.petalOut, clamp01((d - 0.05) / (R - 0.05)));
  if (d < 0.058) col = C.ring;
  if (d < 0.046) col = C.center;

  return col;
}

/** Render the test drawing at the given size with 3×3 supersampling. */
export function makeTestPattern(width = 960, height = 600): RGBAImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const aspect = width / height;
  const ss = 3;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const c = scene(((px + (i + 0.5) / ss) / width) * aspect, (py + (j + 0.5) / ss) / height, aspect);
          r += srgbToLinear(c[0]);
          g += srgbToLinear(c[1]);
          b += srgbToLinear(c[2]);
        }
      }
      const n = ss * ss;
      const o = (py * width + px) * 4;
      data[o] = Math.round(linearToSrgb(r / n) * 255);
      data[o + 1] = Math.round(linearToSrgb(g / n) * 255);
      data[o + 2] = Math.round(linearToSrgb(b / n) * 255);
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}
