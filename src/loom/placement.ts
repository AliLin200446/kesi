/**
 * Where things sit in the loom scene (Phase 7b, B2/B3). Pure math, shared by
 * the renderer (mirrored in cloth.vert / warp.vert) and the UI (projection of
 * annotations, camera targets).
 *
 * World: x across the cloth, y up (gravity), z towards the weaver.
 * Loom-local frame L: x across (centred), y along the warps from the cloth's
 * first row (0) towards the warp beam, z out of the cloth face. The warp
 * sheet rises away from the weaver at LOOM_TILT, like the reference loom.
 *
 * View blend m: 0 = on the loom (tilted, the first rows wrapped round the
 * cloth beam), 1 = off the loom (the flat, upright cloth of Phases 4–6). The
 * cloth centre stays at the world origin through the blend.
 *
 * Sizes are proportions of the cloth width W (warp pitches). They are visual
 * choices for a readable scene, not measurements: a real kesi loom is far
 * wider than a 240-warp demo. TODO: verify against a measured loom.
 */
export type V3 = [number, number, number];

/** Warp sheet rise above the horizontal, radians (reference composition). */
// Visual choice, TODO: verify against a real kesi loom.
export const LOOM_TILT = (28 * Math.PI) / 180;

export interface LoomDims {
  W: number; // cloth width, warps
  H: number; // cloth height, rows × cellAspect
  cellAspect: number;
  clothBeamR: number;
  wrapLen: number; // length of cloth wrapped round the cloth beam (on the loom)
  warpUp: number; // warp length above the cloth's last row to the warp beam
  warpBeamR: number;
  shedMax: number; // shed opening at its widest, warp pitches
  shedAt: number; // distance above the fell where the shed is widest
  shuttleLen: number;
  rackLen: number;
}

export function loomDims(W: number, H: number, cellAspect: number): LoomDims {
  const clothBeamR = 0.06 * W;
  return {
    W, H, cellAspect,
    clothBeamR,
    wrapLen: clothBeamR * 1.0,
    warpUp: Math.max(0.45 * H, 0.35 * W),
    warpBeamR: 0.07 * W,
    // Each half of the shed opens a little wider than the largest shuttle's
    // half-thickness (shuttleRadius ≤ 0.022 W), so a passing shuttle sits
    // between the two layers of warp. Visual proportions, not measured.
    shedMax: 0.03 * W,
    shedAt: 0.09 * W,
    shuttleLen: 0.2 * W,
    rackLen: 1.1 * W,
  };
}

/** Basis of the loom-local frame in world for view blend m (columns X, Y, Z) and its origin. */
export function loomBasis(d: LoomDims, m: number): { X: V3; Y: V3; Z: V3; O: V3 } {
  const beta = (LOOM_TILT - Math.PI / 2) * (1 - m);
  const Y: V3 = [0, Math.cos(beta), Math.sin(beta)];
  const Z: V3 = [0, -Math.sin(beta), Math.cos(beta)];
  const O: V3 = [0, -(d.H / 2) * Y[1], -(d.H / 2) * Y[2]];
  return { X: [1, 0, 0], Y, Z, O };
}

/** Loom-local point → world for view blend m. */
export function toWorld(d: LoomDims, m: number, p: V3): V3 {
  const { X, Y, Z, O } = loomBasis(d, m);
  return [0, 1, 2].map((i) => O[i] + p[0] * X[i] + p[1] * Y[i] + p[2] * Z[i]) as V3;
}

/**
 * Loom-local point of the cloth at arc length s from the first row (and x).
 * Within the wrap the cloth curves round the cloth beam; the wrap shrinks to
 * nothing as m → 1. Mirrored in cloth.vert.
 */
export function clothLocal(d: LoomDims, m: number, x: number, s: number): V3 {
  const wl = d.wrapLen * (1 - m);
  if (s >= wl || wl <= 0) return [x, s, 0];
  const R = d.clothBeamR;
  const phi = (wl - s) / R;
  return [x, wl - R * Math.sin(phi), -R * (1 - Math.cos(phi))];
}

/** World point of cloth cell coordinates (warp units across, rows up), view blend m. */
export function clothWorld(d: LoomDims, m: number, cx: number, row: number): V3 {
  return toWorld(d, m, clothLocal(d, m, cx - d.W / 2, row * d.cellAspect));
}

/** Shed offset (out of the warp sheet) at distance s above a warp's fell, for opening 0..1. */
export function shedOffset(d: LoomDims, s: number, open: number): number {
  if (s <= 0) return 0;
  const q = s / d.shedAt;
  return d.shedMax * open * q * Math.exp(1 - q);
}

/** World anchors of the loom on (m = 0): beams, rails, the shuttle rack. */
export interface LoomLayout {
  clothBeam: V3; // axis centre
  warpBeam: V3;
  railX: number; // |x| of the side rails
  barY: number; // shuttle rack bar: world height, depth, half length
  barZ: number;
  barHalf: number;
  floorY: number;
}

export function loomLayout(d: LoomDims): LoomLayout {
  const clothBeam = toWorld(d, 0, [0, d.wrapLen, -d.clothBeamR]);
  const warpBeam = toWorld(d, 0, [0, d.H + d.warpUp, -d.warpBeamR]);
  // The rack hangs the shuttles above the woven cloth, clear of the warps.
  const over = toWorld(d, 0, [0, 0.72 * d.H, 0]);
  return {
    clothBeam,
    warpBeam,
    railX: d.W / 2 + 0.08 * d.W,
    barY: over[1] + d.shuttleLen + 0.12 * d.W,
    barZ: over[2],
    barHalf: d.rackLen / 2,
    floorY: clothBeam[1] - 1.1 * d.W,
  };
}

/** Rack slot positions along the bar: n evenly spaced; x of slot i. */
export function rackSlotX(d: LoomDims, n: number, i: number): number {
  const L = d.rackLen * 0.92;
  return n <= 1 ? 0 : -L / 2 + (L * i) / (n - 1);
}

/** Shuttle radius for n slots: never wider than a third of the spacing. */
export function shuttleRadius(d: LoomDims, n: number): number {
  const spacing = (d.rackLen * 0.92) / Math.max(1, n - 1);
  return Math.min(0.022 * d.W, 0.33 * spacing);
}
