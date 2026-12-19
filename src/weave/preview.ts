/**
 * 九宫格 previews (CONTRACT §8): run the technique's real rule on a small
 * two-colour grid. The grid has a slanted edge and a curved edge so the
 * stepped boundary (and its short slits) is visible. Rules that are not
 * implemented yet return the flat grid with `placeholder: true`.
 */
import type { GridTechnique, PreviewResult } from '../contracts';
import { QIANG_BAND_WIDTH_DEFAULT, QIANG_TOOTH_LENGTH_DEFAULT, ROW_RATIO_DEFAULT } from './craft-constants';
import { applyBoundaryOutlines } from './outline-boundary';
import { applyQiang } from './qiang';
import { computeRegions } from './regions';
import { paletteToLab } from './techniques';

export const PREVIEW_SIZE = { warps: 24, rows: 11 };

/** Signed horizontal distance (warps) from the boundary; < 0 is colour A. */
function edgeX(w: number, r: number, warps: number, rows: number): number {
  const t = r / (rows - 1);
  // A slanted line with a bulge: steps on every row, curvature mid-height.
  const x = warps * (0.38 + 0.22 * t) + 2.5 * Math.sin(Math.PI * t);
  return w + 0.5 - x;
}

export function previewTechnique(
  t: GridTechnique,
  colors: [number, number],
  palette: Uint8Array,
  size = PREVIEW_SIZE,
): PreviewResult {
  const { warps, rows } = size;
  const [A, B] = colors;
  const cells = new Uint8Array(warps * rows);
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) cells[r * warps + w] = edgeX(w, r, warps, rows) < 0 ? A : B;
  const base = { warps, rows, cellAspect: 1 / ROW_RATIO_DEFAULT, palette };

  if (t.kind === 'outline') {
    const reg = computeRegions(cells, warps, rows);
    const outlines = new Map(reg.boundaries.map((b) => [b.id, { kind: 'outline' as const, width: 1 as const }]));
    return { ...base, cells: applyBoundaryOutlines(cells, warps, rows, palette, reg, outlines).cells, placeholder: false };
  }

  if (t.kind === 'qiang' && t.sub === 'changduan') {
    // 长短戗 uses Codex's long/short threshold rule (qiang.ts). The mixture
    // ratio comes from a linear Lab ramp across a band around the edge.
    const lab = paletteToLab(palette);
    const band = QIANG_BAND_WIDTH_DEFAULT; // same defaults as an assigned 长短戗
    const cellLab = new Float32Array(warps * rows * 3);
    for (let r = 0; r < rows; r++)
      for (let w = 0; w < warps; w++) {
        const s = Math.min(1, Math.max(0, edgeX(w, r, warps, rows) / band + 0.5));
        for (let c = 0; c < 3; c++) cellLab[(r * warps + w) * 3 + c] = lab[A * 3 + c] * (1 - s) + lab[B * 3 + c] * s;
      }
    const q = applyQiang(cells, cellLab, lab, warps, rows, base.cellAspect, {
      mode: 'long',
      bandWidth: band,
      toothLength: QIANG_TOOTH_LENGTH_DEFAULT,
      maxDeltaE: 1000, // preview colours may be far apart
    });
    return { ...base, cells: q.color, placeholder: false };
  }

  // 掼, 结 and the other 戗 arrive with the phase 3 rules.
  return { ...base, cells, placeholder: true };
}
