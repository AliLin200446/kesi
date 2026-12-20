/**
 * Composes one frame of the loom scene (Phase 7b) from the shuttle timeline:
 * where every shuttle is (hanging on the rack, dropping, passing through the
 * shed), the pirn of thread in it, the comb, and the weft behind each passing
 * shuttle. Pure: returns mesh placements; the GL side is loom-renderer.ts.
 */
import type { MeshDraw } from '../render/loom-renderer';
import { combMesh, cylinderMesh, frameMatrix, shuttleMesh, WALNUT_DARK } from './geometry';
import { loomBasis, loomLayout, rackSlotX, shuttleRadius, toWorld, type LoomDims, type V3 } from './placement';
import { rackAssignment, type LoomFrame, type LoomTimeline } from './timeline';

/** Most shuttles on the rack at once (more runs share hooks, see rackAssignment). */
export const RACK_MAX = 48;
/** Bamboo, linear RGB. Visual choice. */
export const BAMBOO: V3 = [0.36, 0.17, 0.06];

const SHUTTLE = shuttleMesh();
const PIRN = cylinderMesh(20);
const COMB = combMesh();

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sc = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];

export interface Pose { pos: V3; axis: V3; up: V3 }

/** Loom-local height at which a shuttle passes above row `row` (in the open shed). */
export function passY(d: LoomDims, row: number): number {
  return (row + 1) * d.cellAspect + 0.55 * d.shedAt;
}

export interface LoomScene {
  draws: MeshDraw[];
  wefts: { a: V3; b: V3; color: V3 }[];
  /** World position of the first passing shuttle (for 跟随梭子), or null. */
  focus: V3 | null;
}

export function composeLoomScene(d: LoomDims, m: number, tl: LoomTimeline | null, f: LoomFrame, paletteLin: Float32Array): LoomScene {
  const draws: MeshDraw[] = [];
  const wefts: LoomScene['wefts'] = [];
  if (!tl || tl.runCount === 0) return { draws, wefts, focus: null };
  const lay = loomLayout(d);
  const { slots, shown } = rackAssignment(tl, f.step, RACK_MAX);
  const Rs = shuttleRadius(d, slots);
  const Ls = d.shuttleLen;
  const B = loomBasis(d, m);
  const colorOf = (c: number): V3 => [paletteLin[c * 3], paletteLin[c * 3 + 1], paletteLin[c * 3 + 2]];
  const slotOf = new Map<number, number>();
  shown.forEach((r, i) => r >= 0 && slotOf.set(r, i));
  const rackPose = (slot: number): Pose => ({
    pos: [rackSlotX(d, slots, slot), lay.barY - 0.02 * d.W - Ls / 2, lay.barZ + 0.03 * d.W],
    axis: [0, -1, 0],
    up: [0, 0, 1],
  });
  const place = (p: Pose, color: V3) => {
    const z = norm(cross(p.axis, p.up));
    const up = cross(z, p.axis);
    draws.push({ mesh: SHUTTLE, model: frameMatrix(sc(p.axis, Ls), sc(up, Rs), sc(z, Rs), p.pos), mat: 3, color: BAMBOO, grain: [Ls, Rs, Rs] });
    draws.push({ mesh: PIRN, model: frameMatrix(sc(p.axis, Ls * 0.48), sc(up, Rs * 0.38), sc(z, Rs * 0.38), p.pos), mat: 4, color, grain: [Ls * 0.48, Rs, Rs] });
  };
  const busy = new Set(f.active.map((a) => a.run));
  shown.forEach((r, slot) => {
    if (r >= 0 && !busy.has(r)) place(rackPose(slot), colorOf(tl.runColor[r]));
  });
  let focus: V3 | null = null;
  for (const a of f.active) {
    const yP = passY(d, a.row);
    const local: V3 = [a.x - d.W / 2, yP, 0];
    const fell: Pose = { pos: toWorld(d, m, local), axis: B.X, up: B.Z };
    // A run beyond the rack's hooks drops from the nearest end of the bar.
    const slot = slotOf.get(a.run) ?? (a.x < d.W / 2 ? 0 : slots - 1);
    const rack = rackPose(slot);
    const e = a.down;
    const pose: Pose = {
      pos: lerp(rack.pos, fell.pos, e),
      axis: norm(lerp(rack.axis, fell.axis, e)),
      up: norm(lerp(rack.up, fell.up, e)),
    };
    pose.pos[1] += 0.12 * d.W * Math.sin(Math.PI * e); // an arc, not a straight drop
    place(pose, colorOf(a.color));
    if (!focus && e > 0.5) focus = pose.pos;
    if (a.weftB > a.weftA + 1e-3) {
      const y = yP + ((a.row + 0.5) * d.cellAspect - yP) * a.beat;
      wefts.push({ a: [a.weftA - d.W / 2, y, 0], b: [a.weftB - d.W / 2, y, 0], color: colorOf(a.color) });
    }
  }
  if (f.comb && f.comb.show > 0.01) {
    const c = f.comb;
    const cw = Math.max(c.x1 - c.x0 + 4, 0.06 * d.W), ch = 0.05 * d.W, cd = 0.012 * d.W;
    // Teeth tips (0.7 ch below the centre) reach the fell when pressed.
    const tipRest = passY(d, c.row) + 0.04 * d.W, tipFell = (c.row + 1) * d.cellAspect;
    const y = tipRest + (tipFell - tipRest) * c.press + 0.7 * ch;
    const pos = toWorld(d, m, [(c.x0 + c.x1) / 2 - d.W / 2, y, 0]);
    draws.push({ mesh: COMB, model: frameMatrix(sc(B.X, cw), sc(B.Y, ch), sc(B.Z, cd), pos), mat: 1, color: WALNUT_DARK, grain: [cw, ch, cd], alpha: c.show });
  }
  return { draws, wefts, focus };
}
