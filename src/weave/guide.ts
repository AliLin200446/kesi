/**
 * ② guided technique choice (UX brief, step 4). Only techniques the weaving
 * rules really produce are offered:
 *   a colour region: 平缂 (plain, the default) or 掼 (stepped shading);
 *   a boundary: 留缝 slit (the default) or 搭梭 join, or 勾 outline,
 *   长短戗, 木梳戗, 凤尾戗 (qiang).
 * Not offered until their rules exist: 结, 包心戗, 虚实戗, 合花戗 (the
 * contract still records them; SPEC §11.1).
 *
 * One function applies a choice to the assignments — used both for the
 * visitor's own drawing and for the large previews, woven through the same
 * build (buildFromDrawing). No preview is drawn by hand. Region choices are
 * shown on the sample cloud; boundary choices on a sample swatch — two
 * colours with one straight vertical boundary — where a 搭梭 join has long
 * slits to close (the cloud's curved edge has mostly 1–2-row slits, which
 * the default interval leaves open).
 */
import type { Assignments, BoundaryTechnique, EdgeHandling, Regions } from '../contracts';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { GUAN_LEVELS_DEFAULT, QIANG_BAND_WIDTH_DEFAULT, QIANG_TOOTH_LENGTH_DEFAULT } from './craft-constants';
import type { Drawing } from '../contracts';
import { createDrawing, demoCloud } from './drawing';
import { guanDefaultColors } from './guan';
import { computeRegions } from './regions';
import { paletteToLab } from './techniques';

export type RegionChoice = 'plain' | 'guan';
export type BoundaryChoice = 'slit' | 'join' | 'outline' | 'changduan' | 'mushu' | 'fengwei';
export type ChoiceKey = RegionChoice | BoundaryChoice;
export type Target = { kind: 'region' | 'boundary'; id: number };

/** `zh` + `roman` (pinyin, or the English the term is known by) name a kesi term; `gloss` is a short English meaning. */
export interface ChoiceDef { key: ChoiceKey; zh: string; roman: string; gloss: string; note: string }

export const REGION_CHOICES: ChoiceDef[] = [
  { key: 'plain', zh: '平缂', roman: 'pingke', gloss: 'plain weave', note: 'One colour, one shuttle, woven flat.' },
  { key: 'guan', zh: '掼', roman: 'guàn', gloss: 'stepped shading', note: 'The colour steps inward from the edge, shade by shade.' },
];
export const BOUNDARY_CHOICES: ChoiceDef[] = [
  { key: 'slit', zh: '留缝', roman: 'slit', gloss: 'left open', note: 'Both colours turn back on neighbouring warps; a slit stays open between them.' },
  { key: 'join', zh: '搭梭', roman: 'dasuo', gloss: 'join', note: 'Every few rows both colours wrap one shared warp, closing the slit.' },
  { key: 'outline', zh: '勾', roman: 'gōu', gloss: 'outline', note: 'A dark line woven along the boundary.' },
  { key: 'changduan', zh: '长短戗', roman: 'changduan qiang', gloss: 'long and short teeth', note: 'Long and short teeth of each colour reach into the other.' },
  { key: 'mushu', zh: '木梳戗', roman: 'mushu qiang', gloss: 'comb teeth', note: 'Even teeth, like a comb.' },
  { key: 'fengwei', zh: '凤尾戗', roman: 'fengwei qiang', gloss: 'phoenix-tail strokes', note: 'Strokes of varied length, like tail feathers.' },
];

export interface ChoiceParams {
  /** Thread colours for 掼, outside → inside; computed when absent. */
  guanColors?: number[];
  guanStep: number;
  outlineWidth: 1 | 2;
  join: EdgeHandling;
}

const QIANG = new Set<ChoiceKey>(['changduan', 'mushu', 'fengwei']);

/** The region a region's most common neighbour across a boundary (for 掼's outer colour). */
export function neighbourColour(reg: Regions, id: number): number {
  let best = -1, bestN = -1;
  for (const b of reg.boundaries) {
    if (b.a !== id && b.b !== id) continue;
    const n = b.vEdges.length + b.hEdges.length;
    if (n > bestN) {
      bestN = n;
      best = reg.regions[b.a === id ? b.b : b.a].color;
    }
  }
  return best >= 0 ? best : reg.regions[id].color;
}

/** Apply `key` to `target`, in place. A boundary takes one of: plain slit / join, 勾, or one 戗. */
export function applyChoice(a: Assignments, reg: Regions, palette: Uint8Array, target: Target, key: ChoiceKey, p: ChoiceParams): void {
  if (target.kind === 'region') {
    if (key === 'guan') {
      const r = reg.regions[target.id];
      const colors = p.guanColors ?? guanDefaultColors(paletteToLab(palette), neighbourColour(reg, target.id), r.color, GUAN_LEVELS_DEFAULT);
      a.regions.set(target.id, { kind: 'guan', colors, stepWidth: p.guanStep, from: 'all', bias: [0, 0] });
    } else a.regions.delete(target.id);
    return;
  }
  const id = target.id;
  if (key === 'slit' || key === 'join') {
    // Stored even when it equals the default, so changing the default for
    // the other boundaries never flips a choice the visitor made here.
    a.boundaries.delete(id);
    a.edges.set(id, key === 'slit' ? { kind: 'slit' } : p.join);
    return;
  }
  // 勾 and 戗 keep the boundary's own slit / join handling (the build applies both).
  const t: BoundaryTechnique = key === 'outline'
    ? { kind: 'outline', width: p.outlineWidth }
    : ({ kind: 'qiang', sub: key, bandWidth: QIANG_BAND_WIDTH_DEFAULT, tooth: QIANG_TOOTH_LENGTH_DEFAULT } as BoundaryTechnique);
  a.boundaries.set(id, [t]);
}

/** The choice `target` has now. */
export function currentChoice(a: Assignments, target: Target): ChoiceKey {
  if (target.kind === 'region') return a.regions.get(target.id)?.kind === 'guan' ? 'guan' : 'plain';
  const list = a.boundaries.get(target.id) ?? [];
  const q = list.find((t) => t.kind === 'qiang');
  if (q && q.kind === 'qiang' && QIANG.has(q.sub as ChoiceKey)) return q.sub as ChoiceKey;
  if (list.some((t) => t.kind === 'outline')) return 'outline';
  return (a.edges.get(target.id) ?? a.defaultEdge).kind;
}

/** 掼 steps inward from a boundary: a region with none has nothing to step from. */
export const guanApplies = (reg: Regions, id: number) => reg.boundaries.some((b) => b.a === id || b.b === id);

/**
 * The places the guide asks about, in order: the colour regions that are
 * motifs (largest first; the ground — the largest region — is left as it is),
 * then their boundaries (longest first). At most `max` of each.
 */
export function guideTargets(reg: Regions, max = 4): Target[] {
  const regs = reg.regions.map((r) => r).sort((x, y) => y.cellCount - x.cellCount);
  const ground = regs[0]?.id ?? -1;
  const motifs = regs.slice(1, 1 + max).map((r) => ({ kind: 'region' as const, id: r.id }));
  const bounds = reg.boundaries
    .map((b) => b)
    .sort((x, y) => y.vEdges.length + y.hEdges.length - (x.vEdges.length + x.hEdges.length))
    .slice(0, max)
    .map((b) => ({ kind: 'boundary' as const, id: b.id }));
  if (ground < 0) return bounds;
  // Region, boundary, region, boundary…: the brief asks about one of each first.
  const out: Target[] = [];
  for (let i = 0; i < Math.max(motifs.length, bounds.length); i++) {
    if (motifs[i]) out.push(motifs[i]);
    if (bounds[i]) out.push(bounds[i]);
  }
  return out;
}

// ---- Large previews: the sample cloud woven with each choice ----

export interface CloudPreview {
  key: ChoiceKey;
  /** Woven on the sample swatch (boundary choices), not the sample cloud. */
  swatch: boolean;
  warps: number;
  rows: number;
  cellAspect: number;
  /** Thread per cell (row 0 at the bottom) and the cell flags, from the build. */
  color: Uint8Array;
  flags: Uint8Array;
  palette: Uint8Array;
  /** The part to show: [w0, r0, w1, r1], end-exclusive. */
  crop: [number, number, number, number];
}

/** The size of the default cloth, so region previews show what the visitor's sample cloud gets. */
export const PREVIEW_CLOUD = { warps: 240, rows: 150 };
/** The sample swatch for boundary choices: two colours, one straight vertical boundary down the middle. */
export const SWATCH = { warps: 48, rows: 22, left: 6, right: 3 }; // indigo | madder: an open slit (light) shows against both

/** The sample cloud's body (the largest moon-white region) and its boundary with the ground. */
export function cloudSubject(reg: Regions): { region: number; boundary: number } {
  const byArea = reg.regions.slice().sort((x, y) => y.cellCount - x.cellCount);
  const ground = byArea[0].id;
  const body = byArea.find((r) => r.color === 1) ?? byArea[1];
  const bnd = reg.boundaries.find((b) => (b.a === ground && b.b === body.id) || (b.b === ground && b.a === body.id));
  return { region: body.id, boundary: bnd ? bnd.id : 0 };
}

/** The sample swatch's drawing (default palette: indigo left, madder right). */
export function sampleSwatch(): Drawing {
  const d = createDrawing(SWATCH.warps, SWATCH.rows);
  for (let r = 0; r < d.rows; r++)
    for (let w = 0; w < d.warps; w++) d.cells[r * d.warps + w] = w < d.warps / 2 ? SWATCH.left : SWATCH.right;
  return d;
}

/**
 * Weave a preview of `key` through the real build: a region choice on the
 * sample cloud's body (the whole cloud shown), a boundary choice on the
 * sample swatch's one boundary (the whole swatch shown).
 */
export function choicePreview(key: ChoiceKey, p: Omit<ChoiceParams, 'guanColors'>, slitMinRun = 2): CloudPreview {
  const isRegion = REGION_CHOICES.some((c) => c.key === key);
  const d = isRegion ? demoCloud(PREVIEW_CLOUD.warps, PREVIEW_CLOUD.rows) : sampleSwatch();
  const reg = computeRegions(d.cells, d.warps, d.rows);
  const a = emptyAssignments();
  let crop: [number, number, number, number];
  let target: Target;
  if (isRegion) {
    const subj = cloudSubject(reg);
    target = { kind: 'region', id: subj.region };
    const [w0, r0, w1, r1] = reg.regions[subj.region].bbox;
    const m = 3;
    crop = [Math.max(0, w0 - m), Math.max(0, r0 - m), Math.min(d.warps, w1 + m), Math.min(d.rows, r1 + m)];
  } else {
    target = { kind: 'boundary', id: 0 };
    crop = [0, 0, d.warps, d.rows];
  }
  applyChoice(a, reg, d.palette, target, key, p);
  const s = buildFromDrawing(d, a, { slitMinRun }, reg).state;
  return { key, swatch: !isRegion, warps: s.warps, rows: s.rows, cellAspect: s.cellAspect, color: s.color, flags: s.flags, palette: d.palette, crop };
}
