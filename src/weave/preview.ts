/**
 * 九宫格 previews (CONTRACT §8): run the technique's real rule on a small
 * two-colour grid, the same functions the cloth uses. The grid has a slanted
 * edge and a curved edge so the stepped boundary (and its short slits) shows.
 * Rules that are not implemented yet return the flat grid with
 * `placeholder: true`.
 */
import type { GridTechnique, PreviewResult } from '../contracts';
import {
  GUAN_LEVELS_DEFAULT,
  GUAN_STEP_WIDTH_DEFAULT,
  QIANG_BAND_WIDTH_DEFAULT,
  QIANG_TOOTH_LENGTH_DEFAULT,
  ROW_RATIO_DEFAULT,
} from './craft-constants';
import { applyGuan, guanDefaultColors } from './guan';
import { applyBoundaryOutlines } from './outline-boundary';
import { applyBoundaryQiang } from './qiang-boundary';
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
  const reg = computeRegions(cells, warps, rows);
  if (reg.regions.length !== 2 || reg.boundaries.length !== 1) return { ...base, cells, placeholder: true };
  const lab = paletteToLab(palette);

  if (t.kind === 'outline') {
    const outlines = new Map([[0, { kind: 'outline' as const, width: 1 as const }]]);
    return { ...base, cells: applyBoundaryOutlines(cells, warps, rows, palette, reg, outlines).cells, placeholder: false };
  }
  if (t.kind === 'guan') {
    // 掼 on the B region, stepping from A's colour towards B's.
    const rid = reg.regionId[warps - 1];
    const out = cells.slice();
    const colorsG = guanDefaultColors(lab, A, B, GUAN_LEVELS_DEFAULT);
    applyGuan(out, reg, warps, rows, base.cellAspect, rid, { kind: 'guan', colors: colorsG, stepWidth: GUAN_STEP_WIDTH_DEFAULT, from: 'all' });
    return { ...base, cells: out, placeholder: false };
  }
  if (t.kind === 'qiang' && (t.sub === 'changduan' || t.sub === 'mushu' || t.sub === 'fengwei')) {
    const out = cells.slice();
    applyBoundaryQiang(cells, out, reg, warps, rows, (c) => lab[c * 3], 0,
      { kind: 'qiang', sub: t.sub, bandWidth: QIANG_BAND_WIDTH_DEFAULT, tooth: QIANG_TOOTH_LENGTH_DEFAULT },
      // 凤尾戗 is sparse: a fixed seed whose strokes show in a 24×11 swatch.
      7);
    return { ...base, cells: out, placeholder: false };
  }

  // 结, 包心戗, 虚实戗, 合花戗 come after the MVP (SPEC §11.1).
  return { ...base, cells, placeholder: true };
}
