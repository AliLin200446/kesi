/**
 * Selection on the drawing: which region or boundary a pointer is on, and
 * the cells to highlight for a selection. Pure, so it is unit tested.
 */
import type { Regions } from '../contracts';
import { boundaryOf } from '../weave/regions';

export type Selection = { kind: 'region'; id: number } | { kind: 'boundary'; id: number } | null;

/** Fraction of a cell, from an edge, that counts as "on the boundary". */
export const EDGE_PICK = 0.34;

/**
 * Pointer in cell (w, r) at fraction (fx, fy) within the cell (fy upwards).
 * Near an edge to a different region → that boundary (nearest edge wins);
 * otherwise the cell's region.
 */
export function pickAt(reg: Regions, warps: number, rows: number, w: number, r: number, fx: number, fy: number): Selection {
  if (w < 0 || r < 0 || w >= warps || r >= rows) return null;
  const i = r * warps + w;
  const id = reg.regionId[i];
  const cand: [number, number][] = [];
  if (w > 0) cand.push([fx, i - 1]);
  if (w + 1 < warps) cand.push([1 - fx, i + 1]);
  if (r > 0) cand.push([fy, i - warps]);
  if (r + 1 < rows) cand.push([1 - fy, i + warps]);
  cand.sort((p, q) => p[0] - q[0]);
  for (const [d, j] of cand) {
    if (d > EDGE_PICK) break;
    const b = boundaryOf(reg, id, reg.regionId[j]);
    if (b >= 0) return { kind: 'boundary', id: b };
  }
  return { kind: 'region', id };
}

/** Raise `mask` to `v` on the selection's cells (a boundary: the cells on both sides of its edges). */
export function markSelection(mask: Uint8Array, reg: Regions, warps: number, s: Selection, v: number): void {
  if (!s) return;
  const set = (i: number) => {
    if (mask[i] < v) mask[i] = v;
  };
  if (s.kind === 'region') {
    for (let i = 0; i < mask.length; i++) if (reg.regionId[i] === s.id) set(i);
    return;
  }
  const b = reg.boundaries[s.id];
  if (!b) return;
  const gaps = warps - 1;
  for (const e of b.vEdges) {
    const r = Math.floor(e / gaps);
    const i = r * warps + (e - r * gaps);
    set(i);
    set(i + 1);
  }
  for (const e of b.hEdges) {
    set(e);
    set(e + warps);
  }
}

export const sameSelection = (a: Selection, b: Selection) =>
  a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);
