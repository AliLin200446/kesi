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
 * visitor's own drawing and for the large previews, which weave the sample
 * cloud with each choice through the same build (buildFromDrawing). No
 * preview is drawn by hand.
 */
import type { Assignments, BoundaryTechnique, EdgeHandling, Regions } from '../contracts';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { GUAN_LEVELS_DEFAULT, QIANG_BAND_WIDTH_DEFAULT, QIANG_TOOTH_LENGTH_DEFAULT } from './craft-constants';
import { demoCloud } from './drawing';
import { guanDefaultColors } from './guan';
import { computeRegions } from './regions';
import { FLAG_JOIN_RIGHT, FLAG_SLIT_RIGHT } from './state';
import { paletteToLab } from './techniques';

export type RegionChoice = 'plain' | 'guan';
export type BoundaryChoice = 'slit' | 'join' | 'outline' | 'changduan' | 'mushu' | 'fengwei';
export type ChoiceKey = RegionChoice | BoundaryChoice;
export type Target = { kind: 'region' | 'boundary'; id: number };

export interface ChoiceDef { key: ChoiceKey; zh: string; en: string; note: string }

export const REGION_CHOICES: ChoiceDef[] = [
  { key: 'plain', zh: '平缂', en: 'plain', note: '一色一梭，平平织满 · one colour, one shuttle, woven flat' },
  { key: 'guan', zh: '掼', en: 'stepped shading', note: '由边向内，一级一级换色 · colour steps inward, level by level' },
];
export const BOUNDARY_CHOICES: ChoiceDef[] = [
  { key: 'slit', zh: '留缝', en: 'slit', note: '两色各自折返，交界留下小孔 · both colours turn back; small holes remain' },
  { key: 'join', zh: '搭梭', en: 'join', note: '长缝每隔几行两色共绕一根经线，缝合上；这朵云的边是曲线，缝多只有一两行，搭梭只缝上最长的 · on long slits both colours wrap one warp every few rows; this cloud\'s curved edge has mostly 1–2-row slits, so only the longest are closed' },
  { key: 'outline', zh: '勾', en: 'outline', note: '沿交界勾一道深色线 · a dark line along the boundary' },
  { key: 'changduan', zh: '长短戗', en: 'long-short qiang', note: '长短齿交错伸进对方 · long and short teeth interlock' },
  { key: 'mushu', zh: '木梳戗', en: 'comb qiang', note: '等长的齿，像梳子 · even teeth, like a comb' },
  { key: 'fengwei', zh: '凤尾戗', en: 'phoenix-tail qiang', note: '长短不一的笔触，像羽尾 · strokes of varied length, like tail feathers' },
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

/** The size of the default cloth, so the previews show what the visitor's sample cloud gets. */
export const PREVIEW_CLOUD = { warps: 240, rows: 150 };

/** The sample cloud's body (the largest moon-white region) and its boundary with the ground. */
export function cloudSubject(reg: Regions): { region: number; boundary: number } {
  const byArea = reg.regions.slice().sort((x, y) => y.cellCount - x.cellCount);
  const ground = byArea[0].id;
  const body = byArea.find((r) => r.color === 1) ?? byArea[1];
  const bnd = reg.boundaries.find((b) => (b.a === ground && b.b === body.id) || (b.b === ground && b.a === body.id));
  return { region: body.id, boundary: bnd ? bnd.id : 0 };
}

/** Weave the sample cloud with `key` on its body or its edge, through the real build. */
export function cloudPreview(key: ChoiceKey, p: Omit<ChoiceParams, 'guanColors'>, size = PREVIEW_CLOUD, slitMinRun = 2): CloudPreview {
  const d = demoCloud(size.warps, size.rows);
  const reg = computeRegions(d.cells, d.warps, d.rows);
  const subj = cloudSubject(reg);
  const a = emptyAssignments();
  const isRegion = REGION_CHOICES.some((c) => c.key === key);
  const target: Target = isRegion ? { kind: 'region', id: subj.region } : { kind: 'boundary', id: subj.boundary };
  applyChoice(a, reg, d.palette, target, key, p);
  const b = buildFromDrawing(d, a, { slitMinRun }, reg);
  const s = b.state;
  // Region choices: the whole cloud. Boundary choices: one close-up of its edge.
  const r = reg.regions[subj.region];
  let crop: [number, number, number, number];
  if (isRegion) {
    const [w0, r0, w1, r1] = r.bbox;
    const m = 3;
    crop = [Math.max(0, w0 - m), Math.max(0, r0 - m), Math.min(d.warps, w1 + m), Math.min(d.rows, r1 + m)];
  } else crop = boundaryCrop(reg, subj, d.warps, d.rows, s.cellAspect, slitMinRun, p.join);
  return { key, warps: s.warps, rows: s.rows, cellAspect: s.cellAspect, color: s.color, flags: s.flags, palette: d.palette, crop };
}

const cropCache = new Map<string, [number, number, number, number]>();
export const CLOSEUP_WARPS = 44;
/**
 * The close-up for boundary choices, the same for all six so they compare
 * like for like: the window on the cloud's edge where the real join rule
 * closes the most slits (the first priority), then where the most slits are
 * open. Counted from two real builds, plain and joined.
 */
function boundaryCrop(
  reg: Regions, subj: { region: number; boundary: number }, warps: number, rows: number, aspect: number, slitMinRun: number, join: EdgeHandling,
): [number, number, number, number] {
  const key = `${warps}x${rows}|${slitMinRun}|${JSON.stringify(join)}`;
  const hit = cropCache.get(key);
  if (hit) return hit;
  const d = demoCloud(warps, rows);
  const open = buildFromDrawing(d, emptyAssignments(), { slitMinRun }, reg).state.flags;
  const joined = buildFromDrawing(d, emptyAssignments(join), { slitMinRun }, reg).state.flags;
  const bnd = reg.boundaries[subj.boundary];
  const id = reg.regionId;
  // Only the cloud's own edge (the ring inside it has slits too).
  const onEdge = (i: number) => {
    const x = id[i], y = id[i + 1];
    return (x === bnd.a && y === bnd.b) || (x === bnd.b && y === bnd.a);
  };
  const cw = CLOSEUP_WARPS, ch = Math.round((cw / aspect) * 0.75);
  // Summed-area table of the score: a join 1000, an open slit 1.
  const W = warps + 1;
  const S = new Int32Array(W * (rows + 1));
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) {
      const i = r * warps + w;
      let v = 0;
      if (w < warps - 1 && onEdge(i)) v = (joined[i] & FLAG_JOIN_RIGHT ? 1000 : 0) + (open[i] & FLAG_SLIT_RIGHT ? 1 : 0);
      S[(r + 1) * W + w + 1] = v + S[r * W + w + 1] + S[(r + 1) * W + w] - S[r * W + w];
    }
  let best: [number, number, number, number] = [0, 0, cw, ch], bestN = -1;
  for (let r0 = 0; r0 + ch <= rows; r0++)
    for (let w0 = 0; w0 + cw <= warps; w0++) {
      const n = S[(r0 + ch) * W + w0 + cw] - S[r0 * W + w0 + cw] - S[(r0 + ch) * W + w0] + S[r0 * W + w0];
      if (n > bestN) { bestN = n; best = [w0, r0, w0 + cw, r0 + ch]; }
    }
  cropCache.set(key, best);
  return best;
}
