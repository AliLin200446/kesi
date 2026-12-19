/**
 * 勾 on chosen boundaries (v2: assigned per boundary, not by a global ΔE
 * threshold). The stroke is woven inside one of the two regions, along the
 * boundary's edges:
 *  - vertical edges: `width` warps (1–2) into the region, never leaving it;
 *  - horizontal edges: one row (a weft row is already thick, SPEC §3).
 * Side: 'darker' (default) = the region whose colour has the lower L*
 * (ties: the lower region id), or explicitly 'a' / 'b'.
 * Colour: the assigned one, else the darkest palette entry by L* (slot 0 is
 * the ground, not necessarily the darkest — CONTRACT §2.6).
 */
import type { BoundaryTechnique, Regions } from '../contracts';
import { darkestIndex, paletteToLab } from './techniques';

type OutlineTech = Extract<BoundaryTechnique, { kind: 'outline' }>;

export function applyBoundaryOutlines(
  cells: Uint8Array,
  warps: number,
  _rows: number,
  palette: Uint8Array,
  reg: Regions,
  outlines: Map<number, OutlineTech>,
): { cells: Uint8Array; outline: Uint8Array } {
  const out = cells.slice();
  const mask = new Uint8Array(cells.length);
  if (outlines.size === 0) return { cells: out, outline: mask };
  const lab = paletteToLab(palette);
  const dark = darkestIndex(lab);
  const gaps = warps - 1;
  for (const [bid, t] of outlines) {
    const bd = reg.boundaries[bid];
    if (!bd) continue;
    const width = t.width === 2 ? 2 : 1;
    let side = bd.a;
    if (t.side === 'b') side = bd.b;
    else if (t.side !== 'a') {
      const la = lab[reg.regions[bd.a].color * 3];
      const lb = lab[reg.regions[bd.b].color * 3];
      side = lb < la ? bd.b : bd.a;
    }
    const color = t.color ?? dark;
    const mark = (i: number) => {
      out[i] = color;
      mask[i] = 1;
    };
    for (const e of bd.vEdges) {
      const r = Math.floor(e / gaps);
      const g = e - r * gaps;
      const left = r * warps + g;
      // Walk away from the edge into the chosen region.
      const start = reg.regionId[left] === side ? left : left + 1;
      const dir = start === left ? -1 : 1;
      for (let k = 0; k < width; k++) {
        const w = start - r * warps + dir * k;
        if (w < 0 || w >= warps) break;
        const i = r * warps + w;
        if (reg.regionId[i] !== side) break;
        mark(i);
      }
    }
    for (const e of bd.hEdges) {
      const i = reg.regionId[e] === side ? e : e + warps;
      if (reg.regionId[i] === side) mark(i);
    }
  }
  return { cells: out, outline: mask };
}
