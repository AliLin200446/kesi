/**
 * KESI v2 shell: ① 画 draw → ② 技 techniques (九宫格) → ③ 织 weave.
 * Everything on screen is derived from the Drawing + Assignments through
 * buildFromDrawing (weave/assemble.ts); the UI only edits those two.
 */
import GUI from 'lil-gui';
import type { Assignments, BoundaryTechnique, Drawing, Regions, RegionTechnique } from './contracts';
import { attachCameraControls, fitCamera, screenToCloth, type Camera } from './interact/camera';
import { attachOrbitControls, clothSurface, fitOrbit, orbitFrame, orbitPick, type Orbit, type Surface } from './interact/orbit';
import { AnnotationLayer, pickAnnotations } from './ui/annotations';
import { canExportVideo, dataCardBlob, download, exportImage, exportVideo, type ExportHost, type ExportSize, type ImageView } from './export/exporter';
import { buildSchedule, writeStepStates, type ScheduleResult } from './weave/schedule';
import { renderSchedule, renderStepCaption } from './ui/schedule-hud';
import { attachImageDrop, pickImage } from './interact/image-input';
import { Renderer, type SilkParams, type ViewOptions } from './render/renderer';
import { DrawPanel, type DrawUI } from './ui/draw-panel';
import { renderHover, renderStats, setSourceName, toast } from './ui/hud';
import { CARDS, TechniqueGrid, type CardDef } from './ui/technique-grid';
import { markSelection, pickAt, sameSelection, type Selection } from './interact/pick';
import { buildFromDrawing, emptyAssignments, remapAssignments, type DrawingBuild } from './weave/assemble';
import { packStateTexture } from './weave/build';
import { computeRuns } from './weave/runs';
import { computeTails, FuzzTimeline, packFuzz, selectTails, tailAppearSteps, tailInstances } from './weave/tails';
import { srgbToLinear } from './weave/color';
import { TAIL_CAP_DEFAULT } from './weave/craft-constants';
import type { Tail } from './contracts';
import {
  GUAN_LEVELS_DEFAULT,
  POCKET_MAX_D_DEFAULT,
  POCKET_MIN_W_DEFAULT,
  RISE_MAX_DEFAULT,
  GUAN_STEP_WIDTH_DEFAULT,
  JIE_BAND_WIDTH_DEFAULT,
  JOIN_INTERVAL_DEFAULT,
  MAX_PALETTE_SIZE,
  MAX_ROWS,
  MAX_WARPS,
  OUTLINE_WIDTH_DEFAULT,
  PICKS_PER_ROW_DEFAULT,
  QIANG_BAND_WIDTH_DEFAULT,
  QIANG_TOOTH_LENGTH_DEFAULT,
  ROW_RATIO_DEFAULT,
  SLIT_MIN_RUN_DEFAULT,
  SLIT_WIDTH_DEFAULT,
  WARP_COLOR_SRGB,
} from './weave/craft-constants';
import { createDrawing, demoCloud, drawingFromImage, floodFill, paintDisc, strokeCells } from './weave/drawing';
import { computeRegions } from './weave/regions';
import { guanDefaultColors } from './weave/guan';
import { gridSize, type RGBAImage } from './weave/resample';
import { darkestIndex, paletteToLab } from './weave/techniques';

type Stage = 'draw' | 'tech' | 'weave';

const canvas = document.getElementById('fabric') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

// ---- Model ----
const expert = {
  slitMinRun: SLIT_MIN_RUN_DEFAULT,
  joinInterval: JOIN_INTERVAL_DEFAULT,
  joinMinLength: 0, // 0 = join every slit; > 0 = only slits at least this many rows long (CONTRACT §3.3)
  outlineWidth: OUTLINE_WIDTH_DEFAULT as 1 | 2, // for newly applied outlines
  guanStep: GUAN_STEP_WIDTH_DEFAULT, // 掼 warp pitches per level, all 掼 regions (expert, C2)
  riseMax: RISE_MAX_DEFAULT, // scheduling tolerances (REGION-SCHEDULING §3, TODO: verify)
  pocketMinW: POCKET_MIN_W_DEFAULT,
  pocketMaxD: POCKET_MAX_D_DEFAULT,
  sameColour: true, // REGION-SCHEDULING §8.2, confirmed by Ali
  warps: 240,
  rows: 150,
  imageColours: MAX_PALETTE_SIZE,
  seed: 1,
};
let stage: Stage = 'draw';
let drawing: Drawing = demoCloud(expert.warps, expert.rows);
let regions: Regions = computeRegions(drawing.cells, drawing.warps, drawing.rows);
let assignments: Assignments = emptyAssignments();
let build: DrawingBuild | null = null;
let selection: Selection = null;
let hover: Selection = null;

const view: ViewOptions = { showGrid: false, showSlits: false, sourceMix: 0, hoverRow: -1 };
const silk: SilkParams = {
  mode: 'silk',
  lightAzimuth: 62,
  lightElevation: 38,
  lightIntensity: 1.0,
  ambient: 0.16,
  sheen: 0.6,
  sheenShift: 0.35,
  exposure: 1.0,
  picksPerRow: PICKS_PER_ROW_DEFAULT,
  fibers: 9,
  relief: 0.8,
  weftFill: 0.96,
  twist: 6,
  dyeJitter: 0.08,
  warpColor: WARP_COLOR_SRGB,
  slitWidth: SLIT_WIDTH_DEFAULT,
  backlight: 0,
  backIntensity: 2.2,
};
const toggles = { backlit: false, flipped: false };
const anim = { autoRotate: false, rotateSpeed: 12 };
const draw: DrawUI = { tool: 'brush', brush: 2, color: 1 };

const cam: Camera = { cx: 0, cy: 0, scale: 1 };
// Weave stage: 3D orbit over a gently bent cloth (SPEC §8.1).
const orbit: Orbit = { yaw: 0, pitch: 0, dist: 100, tx: 0, ty: 0, tz: 0, fov: 0.5 };
const shape = { bend: 0.22, wave: 0.35 };
const surface = (): Surface => ({ width: drawing.warps, height: drawing.rows * drawing.cellAspect, bend: shape.bend, wave: shape.wave });
const fitOrbitNow = (): Orbit => {
  const d = window.devicePixelRatio || 1;
  const narrow = canvas.clientWidth < 760;
  return fitOrbit(surface(), canvas.width, canvas.height, narrow ? 0 : 290 * d, narrow ? 0 : 230 * d);
};
let flipYaw: number | null = null; // target yaw while turning over
let dirty = true;

// ---- Undo: whole-drawing snapshots (cells are small: ≤ 480×300 bytes) ----
// Regions are recomputed on restore instead of stored (they can be large).
type Snap = { d: Drawing; a: Assignments };
const undoStack: Snap[] = [];
const redoStack: Snap[] = [];
const UNDO_MAX = 60;
const cloneDrawing = (d: Drawing): Drawing => ({ ...d, palette: d.palette.slice(), cells: d.cells.slice(), source: d.source });
const cloneAssign = (a: Assignments): Assignments => ({ ...a, regions: new Map(a.regions), boundaries: new Map(a.boundaries), edges: new Map(a.edges) });
const snap = (): Snap => ({ d: cloneDrawing(drawing), a: cloneAssign(assignments) });
function pushUndo(s: Snap = snap()): void {
  undoStack.push(s);
  if (undoStack.length > UNDO_MAX) undoStack.shift();
  redoStack.length = 0;
  drawPanel.setHistory(true, false);
}
function restore(s: Snap): void {
  const resized = s.d.warps !== drawing.warps || s.d.rows !== drawing.rows;
  drawing = s.d;
  assignments = s.a;
  regions = computeRegions(drawing.cells, drawing.warps, drawing.rows);
  selection = hover = null;
  // The restored palette may be shorter (an added thread undone): never keep
  // a brush colour that is not on it.
  draw.color = Math.min(draw.color, drawing.palette.length / 3 - 1);
  drawPanel.setPalette(drawing.palette);
  rebuild(resized);
}
function undo(): void {
  const s = undoStack.pop();
  if (!s) return;
  redoStack.push(snap());
  restore(s);
  drawPanel.setHistory(undoStack.length > 0, true);
}
function redo(): void {
  const s = redoStack.pop();
  if (!s) return;
  undoStack.push(snap());
  restore(s);
  drawPanel.setHistory(true, redoStack.length > 0);
}

// ---- Layout / camera ----
const extent = () => ({ width: drawing.warps, height: drawing.rows * drawing.cellAspect });
const fit = () => {
  const d = window.devicePixelRatio || 1;
  const narrow = canvas.clientWidth < 760;
  const l = narrow
    ? { left: 12, right: 12, top: 64, bottom: canvas.clientHeight * 0.46 + 12 }
    : { left: stage === 'weave' ? 250 : 330, right: 250, top: 70, bottom: 40 };
  return fitCamera(extent(), canvas.width, canvas.height, {
    left: l.left * d, right: l.right * d, top: l.top * d, bottom: l.bottom * d,
  });
};

// ---- Build ----
function rebuild(refit: boolean): boolean {
  let b: DrawingBuild;
  try {
    b = buildFromDrawing(drawing, assignments, { slitMinRun: expert.slitMinRun }, regions);
  } catch (err) {
    toast(`Weave failed: ${(err as Error).message}`);
    return false;
  }
  build = b;
  schedule = null;
  tailData = null;
  tailRuns = computeRuns(b.state.segments).count; // cheap; the tails themselves are built in the weave stage
  if (stage === 'weave') ensureSchedule();
  uploadWithProgress();
  if (stage === 'weave') ensureTails();
  renderer.uploadSource(drawingImage(drawing));
  renderStats(b, expert.slitMinRun, tailInfo());
  uploadHilite();
  updateGrid();
  if (refit) Object.assign(cam, fit());
  dirty = true;
  (window as unknown as { kesi: unknown }).kesi = {
    build, drawing, regions, assignments, cam, view, silk, anim, toggles, expert, renderer, orbit, shape, weaving,
    schedule: () => schedule,
    tailOpts, applyTailCap: () => { applyTailCap(); if (build) renderStats(build, expert.slitMinRun, tailInfo()); dirty = true; },
    // Debug only: renders what is on the loom now (no finished-cloth setup, no export guard).
    exportBlob: (kind: ImageView | 'card', size: ExportSize = '1080p') => kind === 'card' ? dataCardBlob({ build: build!, assignments, runs: tailRuns, slitMinRun: expert.slitMinRun }) : exportImage(exportHost, size, kind),
    exportVideoBlob: (size: ExportSize = '1080p') => exportVideo(exportHost, size, () => {}, new AbortController().signal),
    rebuild, commitDrawing, setStage, useImage, select: (s: Selection) => { selection = s; uploadHilite(); updateGrid(); dirty = true; },
    applyCard: (key: string) => onCard(CARDS.find((c) => c.key === key)!), markDirty: () => (dirty = true),
  };
  return true;
}

/** The drawing as an image (top row first) for the 画稿 overlay. */
function drawingImage(d: Drawing): RGBAImage {
  const data = new Uint8ClampedArray(d.warps * d.rows * 4);
  for (let r = 0; r < d.rows; r++)
    for (let w = 0; w < d.warps; w++) {
      const c = d.cells[r * d.warps + w] * 3;
      const o = ((d.rows - 1 - r) * d.warps + w) * 4;
      data[o] = d.palette[c];
      data[o + 1] = d.palette[c + 1];
      data[o + 2] = d.palette[c + 2];
      data[o + 3] = 255;
    }
  return { width: d.warps, height: d.rows, data };
}

/** While a stroke is in progress: show the raw cells without rebuilding. */
function uploadDraftCells(): void {
  if (!build) return;
  const s = build.state;
  if (s.warps !== drawing.warps || s.rows !== drawing.rows) return;
  const packed = packStateTexture(s);
  for (let i = 0; i < drawing.cells.length; i++) packed[i * 4] = drawing.cells[i];
  renderer.uploadState({ ...s, palette: drawing.palette, paletteSize: drawing.palette.length / 3 }, packed);
  dirty = true;
}

/** Commit a drawing edit: regions, keep assignments on their regions, rebuild. */
function commitDrawing(refit = false): void {
  const next = computeRegions(drawing.cells, drawing.warps, drawing.rows);
  const before = regions;
  regions = next;
  if (assignments.regions.size + assignments.boundaries.size + assignments.edges.size > 0) {
    const m = remapAssignments(assignments, before, next);
    assignments = m.assignments;
    if (m.dropped) toast(`${m.dropped} 处技法随色区消失 · ${m.dropped} technique(s) removed with their region`);
  }
  selection = hover = null;
  rebuild(refit);
}

function replaceDrawing(d: Drawing, name: string): void {
  pushUndo();
  drawing = d;
  regions = computeRegions(d.cells, d.warps, d.rows);
  assignments = emptyAssignments(assignments.defaultEdge);
  selection = hover = null;
  draw.color = Math.min(draw.color, d.palette.length / 3 - 1);
  drawPanel.setPalette(d.palette);
  setSourceName(name);
  rebuild(true);
}

// ---- Hit testing ----
function cellAt(e: PointerEvent | MouseEvent): { w: number; r: number; fx: number; fy: number } | null {
  const dpr = window.devicePixelRatio || 1;
  let x: number, y: number;
  if (stage === 'weave') {
    const hit = orbitPick(orbit, surface(), e.offsetX * dpr, e.offsetY * dpr, canvas.width, canvas.height);
    if (!hit) return null;
    [x, y] = hit;
  } else [x, y] = screenToCloth(cam, e.offsetX * dpr, e.offsetY * dpr, canvas.width, canvas.height);
  const yr = y / drawing.cellAspect;
  const w = Math.floor(x);
  const r = Math.floor(yr);
  if (w < 0 || r < 0 || w >= drawing.warps || r >= drawing.rows) return null;
  return { w, r, fx: x - w, fy: yr - r };
}

/** Region under the pointer, or a boundary when the pointer is near a cell edge between regions. */
function pick(e: PointerEvent | MouseEvent): Selection {
  const c = cellAt(e);
  return c ? pickAt(regions, drawing.warps, drawing.rows, c.w, c.r, c.fx, c.fy) : null;
}
const sameSel = sameSelection;

// ---- Highlight mask ----
function uploadHilite(): void {
  const mask = new Uint8Array(drawing.warps * drawing.rows);
  if (stage === 'tech') {
    markSelection(mask, regions, drawing.warps, hover, 128);
    markSelection(mask, regions, drawing.warps, selection, 255);
  }
  renderer.uploadHilite(mask, drawing.warps, drawing.rows);
  dirty = true;
}

// ---- Techniques ----
const lab = () => paletteToLab(drawing.palette);
function selectionColors(): [number, number] {
  if (selection?.kind === 'boundary') {
    const b = regions.boundaries[selection.id];
    return [regions.regions[b.a].color, regions.regions[b.b].color];
  }
  if (selection?.kind === 'region') {
    const c = regions.regions[selection.id].color;
    // Its most common neighbour across a boundary.
    let best = -1, bestN = -1;
    for (const b of regions.boundaries) {
      if (b.a !== selection.id && b.b !== selection.id) continue;
      const n = b.vEdges.length + b.hEdges.length;
      if (n > bestN) { bestN = n; best = regions.regions[b.a === selection.id ? b.b : b.a].color; }
    }
    return [best >= 0 ? best : 0, c];
  }
  return [1, 3];
}
function activeKeys(): Set<string> {
  const out = new Set<string>();
  if (selection?.kind === 'boundary') {
    for (const t of assignments.boundaries.get(selection.id) ?? []) out.add(t.kind === 'outline' ? 'outline' : t.sub);
  } else if (selection?.kind === 'region') {
    const t = assignments.regions.get(selection.id);
    if (t && t.kind !== 'flat') out.add(t.kind === 'qiang' ? t.sub : t.kind);
  }
  return out;
}
function selectionLabel(): string {
  const pal = drawing.palette;
  const chip = (c: number) => `<i class="chip" style="background:rgb(${pal[c * 3]},${pal[c * 3 + 1]},${pal[c * 3 + 2]})"></i>`;
  if (selection?.kind === 'region') {
    const r = regions.regions[selection.id];
    return `色区 region ${chip(r.color)} ${r.cellCount} cells`;
  }
  if (selection?.kind === 'boundary') {
    const b = regions.boundaries[selection.id];
    return `边界 boundary ${chip(regions.regions[b.a].color)}|${chip(regions.regions[b.b].color)} ${b.vEdges.length}+${b.hEdges.length} edges`;
  }
  return '';
}
function onCard(card: CardDef): void {
  if (!selection || selection.kind !== card.target) return;
  pushUndo();
  const active = activeKeys().has(card.key);
  if (selection.kind === 'boundary') {
    let list = [...(assignments.boundaries.get(selection.id) ?? [])];
    if (card.key === 'outline') {
      list = list.filter((t) => t.kind !== 'outline');
      if (!active) list.push({ kind: 'outline', width: expert.outlineWidth });
    } else {
      // One qiang per boundary: picking another replaces it.
      list = list.filter((t) => t.kind !== 'qiang');
      if (!active && card.tech.kind === 'qiang' && card.tech.sub !== 'baoxin') {
        list.push({ kind: 'qiang', sub: card.tech.sub, bandWidth: QIANG_BAND_WIDTH_DEFAULT, tooth: QIANG_TOOTH_LENGTH_DEFAULT } as BoundaryTechnique);
      }
    }
    if (list.length) assignments.boundaries.set(selection.id, list);
    else assignments.boundaries.delete(selection.id);
  } else {
    const r = regions.regions[selection.id];
    const [nb] = selectionColors();
    const dark = darkestIndex(lab());
    let t: RegionTechnique | null = null;
    if (!active) {
      if (card.key === 'guan') t = { kind: 'guan', colors: guanDefaultColors(lab(), nb, r.color, GUAN_LEVELS_DEFAULT), stepWidth: expert.guanStep, from: 'all', bias: [0, 0] };
      else if (card.key === 'jie') t = { kind: 'jie', color: dark, bandWidth: JIE_BAND_WIDTH_DEFAULT };
      else if (card.key === 'baoxin') t = { kind: 'qiang', sub: 'baoxin', edgeColor: nb, coreColor: r.color, depth: QIANG_BAND_WIDTH_DEFAULT, tooth: QIANG_TOOTH_LENGTH_DEFAULT };
    }
    if (t) assignments.regions.set(selection.id, t);
    else assignments.regions.delete(selection.id);
  }
  rebuild(false);
  if (!active && PENDING_CARDS.has(card.key)) {
    toast(`${card.zh} 已记录；在投稿保底线之后实现 · recorded; woven after the MVP`);
  }
}
/** Cards whose rules come after the MVP (SPEC §11.1): recorded, not woven. */
const PENDING_CARDS = new Set(['jie', 'baoxin', 'xushi', 'hehua']);
function updateGrid(): void {
  const ov = selection?.kind === 'boundary' ? assignments.edges.get(selection.id) : undefined;
  grid.update({
    selection,
    label: selectionLabel(),
    colors: selectionColors(),
    palette: drawing.palette,
    active: activeKeys(),
    defaultEdge: assignments.defaultEdge.kind,
    override: ov ? ov.kind : 'default',
    outlineWidth: selection?.kind === 'boundary'
      ? ((assignments.boundaries.get(selection.id) ?? []).find((t) => t.kind === 'outline') as { width: 1 | 2 } | undefined)?.width ?? null
      : null,
    qiang: selection?.kind === 'boundary'
      ? ((assignments.boundaries.get(selection.id) ?? []).find((t) => t.kind === 'qiang') as { sub: string; bandWidth: number; tooth: number } | undefined) ?? null
      : null,
    horizontalOnly: selection?.kind === 'boundary' && regions.boundaries[selection.id].vEdges.length === 0,
    guan: (() => {
      const t = selection?.kind === 'region' ? assignments.regions.get(selection.id) : undefined;
      return t?.kind === 'guan' ? t.colors : null;
    })(),
  });
}
const joinEdge = () => ({ kind: 'join' as const, interval: expert.joinInterval, ...(expert.joinMinLength > 0 ? { minLength: expert.joinMinLength } : {}) });

// ---- UI ----
const left = document.getElementById('left')!;
const drawPanel = new DrawPanel(left, draw, {
  onTool: () => updateCursor(),
  onAddThread: (rgb) => {
    const n = drawing.palette.length / 3;
    for (let i = 0; i < n; i++) {
      if (drawing.palette[i * 3] === rgb[0] && drawing.palette[i * 3 + 1] === rgb[1] && drawing.palette[i * 3 + 2] === rgb[2]) {
        draw.color = i;
        drawPanel.sync();
        return;
      }
    }
    if (n >= MAX_PALETTE_SIZE) {
      toast(`最多 ${MAX_PALETTE_SIZE} 色 · at most ${MAX_PALETTE_SIZE} threads`);
      return;
    }
    pushUndo();
    const p = new Uint8Array((n + 1) * 3);
    p.set(drawing.palette);
    p.set(rgb, n * 3);
    drawing = { ...drawing, palette: p };
    draw.color = n;
    drawPanel.setPalette(p);
    rebuild(false);
  },
  onDemo: () => replaceDrawing(demoCloud(expert.warps, expert.rows), '云纹示范 demo cloud (procedural)'),
  onBlank: () => replaceDrawing(createDrawing(expert.warps, expert.rows), '空白 blank'),
  onImage: () => pickImage(useImage, toast),
  onUndo: undo,
  onRedo: redo,
});
drawPanel.setPalette(drawing.palette);
drawPanel.setHistory(false, false);

const grid = new TechniqueGrid(left, {
  onCard,
  onDefaultEdge: (k) => {
    if (assignments.defaultEdge.kind === k) return;
    pushUndo();
    assignments.defaultEdge = k === 'slit' ? { kind: 'slit' } : joinEdge();
    rebuild(false);
  },
  onEdgeOverride: (k) => {
    if (selection?.kind !== 'boundary') return;
    pushUndo();
    if (k === 'default') assignments.edges.delete(selection.id);
    else assignments.edges.set(selection.id, k === 'slit' ? { kind: 'slit' } : joinEdge());
    rebuild(false);
  },
  onOutlineWidth: (w) => {
    if (selection?.kind !== 'boundary') return;
    const list = assignments.boundaries.get(selection.id);
    if (!list) return;
    pushUndo();
    assignments.boundaries.set(selection.id, list.map((t) => (t.kind === 'outline' ? { ...t, width: w } : t)));
    rebuild(false);
  },
  onQiangParams: (bandWidth, tooth) => {
    if (selection?.kind !== 'boundary') return;
    const list = assignments.boundaries.get(selection.id);
    if (!list) return;
    pushUndo();
    assignments.boundaries.set(selection.id, list.map((t) => (t.kind === 'qiang' ? { ...t, bandWidth, tooth } : t)));
    rebuild(false);
  },
  onGuanLevels: (n) => {
    const t = selection?.kind === 'region' ? assignments.regions.get(selection.id) : undefined;
    if (!t || t.kind !== 'guan' || selection?.kind !== 'region') return;
    pushUndo();
    const [nb] = selectionColors();
    assignments.regions.set(selection.id, { ...t, colors: guanDefaultColors(lab(), nb, regions.regions[selection.id].color, n) });
    rebuild(false);
    if (assignments.regions.get(selection.id)!.kind === 'guan' && (assignments.regions.get(selection.id) as { colors: number[] }).colors.length < n)
      toast('色板里中间色不够，级数少于所选 · not enough in-between threads on the palette for that many levels');
  },
  onGuanColor: (level, color) => {
    const t = selection?.kind === 'region' ? assignments.regions.get(selection.id) : undefined;
    if (!t || t.kind !== 'guan' || selection?.kind !== 'region') return;
    pushUndo();
    const colors = t.colors.slice();
    colors[level] = color;
    assignments.regions.set(selection.id, { ...t, colors });
    rebuild(false);
  },
  onClearSelection: () => {
    selection = null;
    uploadHilite();
    updateGrid();
  },
});

// Weave stage controls.
const weavePanel = document.createElement('section');
weavePanel.className = 'panel weave';
weavePanel.innerHTML = `
  <p class="hint"><span class="zh">通经断纬：每块颜色各用一梭，交界处留下缝。</span><span class="en">Continuous warp, discontinuous weft: one shuttle per colour, slits where colours meet.</span></p>
  <div class="row col">
    <button data-t="backlit">逆光 hold to the light</button>
    <button data-t="flipped">翻面 turn over</button>
    <button data-t="slits">标缝 mark slits</button>
    <button data-t="rotate">转光 rotate light</button>
  </div>
  <details class="slit-more"><summary>缝与 dithering · slits</summary>  <p class="note slit-note"><span class="zh">缝：同一行里两色在相邻经线上各自折返，留下的小孔。台阶边界拆成一串短缝，像虚线。戗把一条长缝打碎成许多短缝（dithering：一条硬边 → 许多小孔）。</span><br><span class="en">A slit is where two colours turn back on neighbouring warps in one row. Stepped edges become dotted lines of short slits; 戗 breaks one long slit into many short ones (dithering: one hard edge → many small holes).</span></p></details>
  <div class="lbl">织造 weaving</div>
  <div class="row play">
    <button class="playbtn">▶ 织 weave</button>
    <button class="mode on" data-mode="regions">分区 regions</button>
    <button class="mode" data-mode="rows">逐行 rows</button>
  </div>
  <div class="row size"><input type="range" min="0" max="1000" step="1" value="1000" class="progress"><output class="progress-out">成品</output></div>
  <div class="row size"><span class="lbl">速度 speed</span><input type="range" min="0" max="1000" step="1" value="500" class="speed"><output class="speed-out"></output></div>
  <p class="caption"></p>
  <div class="regionbars"></div>
  <p class="note mode-note"></p>
  <div class="lbl">输出 export</div>
  <div class="export">
    <div class="row"><select class="exp-size"><option value="4K">4K 3840×2160</option><option value="1080p">1080p 1920×1080</option></select></div>
    <div class="row">
      <button data-exp="front">正面 front</button>
      <button data-exp="back">背面 back</button>
      <button data-exp="backlit">逆光 backlit</button>
    </div>
    <div class="row">
      <button data-exp="card">数据卡 data card</button>
      <button data-exp="video">视频 video · mp4</button>
    </div>
    <p class="note">图片和视频按固定尺寸逐帧离屏渲染，导出的是织完的成品。视频 24 秒：环绕 → 逆光 → 翻面看线头（需要 Chrome）。<br><span class="en">Fixed-size, frame-by-frame renders of the finished cloth. Video, 24 s: orbit → backlight → turn over to the tails (Chrome).</span></p>
  </div>`;
left.appendChild(weavePanel);
const weaveBtns = [...weavePanel.querySelectorAll<HTMLButtonElement>('[data-t]')];

// ---- Annotations (SPEC §5.3) ----
const annos = new AnnotationLayer(document.body);
/** Css px of an event's place (a cell, or for join / slit-long the gap after `warp`); null off screen or facing away. */
function projectCell(warp: number, row: number, gap = false): [number, number] | null {
  if (!build) return null;
  const s = build.state;
  const fr = orbitFrame(orbit, canvas.width / canvas.height);
  const sf = surface();
  const u = (warp + (gap ? 1 : 0.5)) / s.warps, v = (row + 0.5) / s.rows;
  const p = clothSurface(sf, u, v);
  // Hidden behind the cloth: the surface normal points away from the eye.
  const e = 1e-3, pu = clothSurface(sf, u + e, v), pv = clothSurface(sf, u, v + e);
  const du = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]], dv = [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]];
  const nrm = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const toEye = [fr.eye[0] - p[0], fr.eye[1] - p[1], fr.eye[2] - p[2]];
  // The cloth is thin: a cell shows from either side, unless seen edge-on.
  const facing = (nrm[0] * toEye[0] + nrm[1] * toEye[1] + nrm[2] * toEye[2]) / (Math.hypot(...nrm) * Math.hypot(...toEye));
  if (Math.abs(facing) < 0.08) return null;
  const m = fr.viewProj;
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 0) return null;
  const nx = x / w, ny = y / w;
  if (Math.abs(nx) > 1 || Math.abs(ny) > 1) return null;
  return [(nx * 0.5 + 0.5) * canvas.clientWidth, (0.5 - ny * 0.5) * canvas.clientHeight];
}

// ---- Export (SPEC §5.4 / §9) ----
let exporting = false;
let exportSilk: SilkParams = silk; // frozen copy while exporting (the light must not move mid-video)
const exportHost: ExportHost = {
  canvas,
  surface: () => surface(),
  render: (o, backlight) =>
    renderer.render(cam, view, { ...exportSilk, backlight }, { orbit: o, surface: surface(), stepK: Infinity, showTails: tailOpts.show }),
};

/** Run an export on the finished cloth, covering the screen; restores the weaving state after. */
async function runExport(kind: ImageView | 'card' | 'video', size: ExportSize): Promise<void> {
  if (exporting || !build) return;
  exporting = true; // before any await: a second click must not start another export
  if (kind === 'video' && !(await canExportVideo(size))) {
    exporting = false;
    toast('这个浏览器不能编码 H.264 视频，请用 Chrome · this browser cannot encode H.264 video; use Chrome');
    return;
  }
  const saved = { k: weaving.k, playing: weaving.playing };
  exportSilk = { ...silk };
  const ac = new AbortController();
  const cover = document.createElement('div');
  cover.className = 'export-cover';
  cover.innerHTML = `<div>导出中 exporting…</div><progress max="1" value="0"></progress><div class="exp-n"></div>${kind === 'video' ? '<button>取消 cancel</button>' : ''}`;
  cover.querySelector('button')?.addEventListener('click', () => ac.abort());
  document.body.appendChild(cover);
  const bar = cover.querySelector('progress')!, label = cover.querySelector('.exp-n')!;
  try {
    weaving.playing = false;
    weaving.k = null;
    annos.clear();
    applyProgress(true);
    ensureTails();
    if (kind === 'card') {
      download(await dataCardBlob({ build, assignments, runs: tailRuns, slitMinRun: expert.slitMinRun }), 'kesi-data-card.png');
    } else if (kind === 'video') {
      const t0 = performance.now();
      const blob = await exportVideo(exportHost, size, (f, n) => {
        bar.value = f / n;
        label.textContent = `${f} / ${n} frames`;
      }, ac.signal);
      download(blob, `kesi-orbit-backlight-back-${size}.mp4`);
      toast(`视频已导出 · video exported (${(blob.size / 1e6).toFixed(1)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s)`);
    } else {
      download(await exportImage(exportHost, size, kind), `kesi-${kind}-${size}.png`);
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') toast('已取消导出 · export cancelled');
    else toast(`导出失败 · export failed: ${(err as Error).message}`);
  } finally {
    cover.remove();
    weaving.k = saved.k;
    weaving.playing = saved.playing;
    exportSilk = silk;
    exporting = false;
    applyProgress(true);
    updateWeaveUi(true);
    resize(); // a window resize during the export was skipped
    dirty = true;
  }
}
const expSize = weavePanel.querySelector<HTMLSelectElement>('.exp-size')!;
weavePanel.querySelectorAll<HTMLButtonElement>('[data-exp]').forEach((b) =>
  b.addEventListener('click', () => void runExport(b.dataset.exp as ImageView | 'card' | 'video', expSize.value as ExportSize)),
);
// ---- Weaving (分区推进, REGION-SCHEDULING) ----
// The schedule gives every cell a step; at step k cells of earlier steps are
// beaten, step k is laid, later steps are unwoven (CONTRACT §5.1). The A
// channel of the state texture is rewritten for the cells whose state changed.
const progressEl = weavePanel.querySelector<HTMLInputElement>('.progress')!;
const progressOut = weavePanel.querySelector<HTMLOutputElement>('.progress-out')!;
const speedEl = weavePanel.querySelector<HTMLInputElement>('.speed')!;
const speedOut = weavePanel.querySelector<HTMLOutputElement>('.speed-out')!;
const playBtn = weavePanel.querySelector<HTMLButtonElement>('.playbtn')!;
const captionEl = weavePanel.querySelector<HTMLParagraphElement>('.caption')!;
const barsEl = weavePanel.querySelector<HTMLDivElement>('.regionbars')!;
const modeNote = weavePanel.querySelector<HTMLParagraphElement>('.mode-note')!;
const modeBtns = [...weavePanel.querySelectorAll<HTMLButtonElement>('.mode')];
let schedule: ScheduleResult | null = null;
/** k: current step (fractional while playing); null = finished cloth (all beaten). */
const weaving = { k: null as number | null, playing: false, mode: 'regions' as 'regions' | 'rows', stepsPerSec: 40 };
let packed: Uint8Array | null = null;
let shownK = -2; // integer step the texture shows; -1 = finished

// ---- Thread tails (SPEC §8.3): data from the shuttle runs ----
// Built only in the weave stage (like the schedule); counts are always shown.
const tailOpts = { cap: TAIL_CAP_DEFAULT, show: true };
let tailRuns = 0;
let tailData: {
  tails: Tail[]; drawn: Uint32Array; isDrawn: Uint8Array; pal: Float32Array;
  timeline: FuzzTimeline | null; fuzzK: number; bufAll: Uint8Array; bufRest: Uint8Array;
} | null = null;

function tailInfo() {
  return { runs: tailRuns, tails: tailRuns * 2, drawn: tailData ? tailData.drawn.length : Math.min(tailRuns * 2, tailOpts.cap) };
}

/** Build the tails, the drawn subset and their GPU data (weave stage only). */
function ensureTails(): void {
  if (tailData || !build) return;
  const s = build.state;
  const tails = computeTails(s.segments, computeRuns(s.segments), assignments.seed);
  const pal = new Float32Array(32 * 3);
  for (let i = 0; i < s.paletteSize * 3; i++) pal[i] = srgbToLinear(s.palette[i] / 255);
  const n = s.warps * s.rows * 4;
  tailData = { tails, drawn: new Uint32Array(0), isDrawn: new Uint8Array(tails.length), pal, timeline: null, fuzzK: NaN, bufAll: new Uint8Array(n), bufRest: new Uint8Array(n) };
  applyTailCap();
}

/** The cap decides which tails are ribbons; the rest feed the fuzz layer. */
function applyTailCap(): void {
  if (!tailData || !build) return;
  const s = build.state;
  tailData.drawn = selectTails(tailData.tails, tailOpts.cap);
  tailData.isDrawn.fill(0);
  tailData.drawn.forEach((i) => (tailData!.isDrawn[i] = 1));
  renderer.uploadTails(tailInstances(tailData.tails, tailData.drawn, s.cellAspect, { warps: s.warps, rows: s.rows }), new Float32Array(tailData.drawn.length));
  resetTailSteps();
}

/** Appearance steps follow the schedule (step numbers in `order`); none outside weaving. */
function resetTailSteps(): void {
  if (!tailData || !build) return;
  const s = build.state;
  const steps = schedule ? tailAppearSteps(tailData.tails, schedule.order, s.warps) : new Float32Array(tailData.tails.length);
  renderer.uploadTailSteps(Float32Array.from(tailData.drawn, (i) => steps[i]));
  tailData.timeline = new FuzzTimeline(tailData.tails, steps, tailData.isDrawn, s.warps, s.rows, s.cellAspect, tailData.pal);
  tailData.fuzzK = NaN;
  updateFuzz();
}

/** Fuzz textures hold only the tails there at the current step. */
function updateFuzz(): void {
  if (!tailData?.timeline || !build) return;
  const k = currentStepK();
  if (k === tailData.fuzzK) return;
  tailData.fuzzK = k;
  tailData.timeline.setStep(k);
  packFuzz(tailData.timeline.all, tailData.bufAll);
  packFuzz(tailData.timeline.rest, tailData.bufRest);
  renderer.uploadFuzz(tailData.bufAll, tailData.bufRest, build.state.warps, build.state.rows);
}

/** The step the cloth shows: Infinity when finished or not weaving. */
function currentStepK(): number {
  return stage === 'weave' && weaving.k !== null && schedule && weaving.k < schedule.stepCount ? Math.floor(weaving.k) : Infinity;
}

function ensureSchedule(): ScheduleResult | null {
  if (schedule || !build) return schedule;
  const s = build.state;
  schedule = buildSchedule(
    { warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: build.join, techKind: build.techKind, slit: build.slit, regionId: build.regions.regionId },
    { mode: weaving.mode, riseMax: expert.riseMax, pocketMinW: expert.pocketMinW, pocketMaxD: expert.pocketMaxD, sameColour: expert.sameColour, slitMinRun: expert.slitMinRun },
  );
  if (weaving.k !== null) weaving.k = Math.min(weaving.k, schedule.stepCount);
  resetTailSteps();
  return schedule;
}

function uploadWithProgress(): void {
  if (!build) return;
  const s = build.state;
  packed = packStateTexture(s);
  shownK = -2;
  annos.clear(); // labels point at cells of the old grid
  applyProgress(true);
}

/** Write cell states for the current step into the texture (only what changed, unless `full`). */
function applyProgress(full = false): void {
  if (!build || !packed) return;
  const s = build.state;
  // Only the weave stage shows progress: elsewhere the cloth is finished and
  // no schedule is built (drawing edits would otherwise re-schedule).
  const sch = stage === 'weave' && weaving.k !== null ? ensureSchedule() : null;
  const k = sch && weaving.k !== null && weaving.k < sch.stepCount ? Math.floor(weaving.k) : -1;
  if (!full && k === shownK) return;
  if (sch && k >= 0 && k > shownK && !exporting)
    // From the finished cloth (shownK < 0) only the step landed on is announced.
    annos.announce(pickAnnotations(sch.events, shownK >= 0 ? shownK : k - 1, k, weaving.playing ? weaving.stepsPerSec : 40), expert.slitMinRun, performance.now());
  else if (k < shownK || k < 0) annos.clear();
  writeStepStates(packed, sch ?? { order: new Uint32Array(0), cellStart: new Uint32Array(0), cells: new Uint32Array(0) }, k, s.cellState, full || shownK < 0 ? -1 : shownK);
  shownK = k;
  renderer.uploadState(s, packed);
  updateFuzz();
  dirty = true;
  updateWeaveUi();
}

let uiStamp = 0;
function updateWeaveUi(force = false): void {
  const now = performance.now();
  if (!force && now - uiStamp < 120) return;
  uiStamp = now;
  const sch = schedule;
  const total = sch?.stepCount ?? 0;
  const k = weaving.k;
  progressOut.textContent = k === null || !sch || k >= total ? '成品' : `${Math.floor(k)} / ${total}`;
  if (document.activeElement !== progressEl) progressEl.value = String(k === null || !total ? 1000 : Math.round((Math.min(k, total) / total) * 1000));
  playBtn.textContent = weaving.playing ? '❚❚ 暂停 pause' : '▶ 织 weave';
  modeBtns.forEach((b) => b.classList.toggle('on', b.dataset.mode === weaving.mode));
  modeNote.innerHTML = weaving.mode === 'regions'
    ? '<span class="zh">分区推进：每一块只要求它脚下已经织好，像按依赖图执行的分块填充，不是逐行扫描。</span><br><span class="en">Region order: each block only needs the row beneath it woven — a dependency-ordered tile fill, not a scanline.</span>'
    : '<span class="zh">逐行：整幅自下而上，像扫描线。织成的布和分区推进完全一样，只是过程不同。</span><br><span class="en">Row by row, bottom to top, like a scanline. The finished cloth is identical; only the process differs.</span>';
  if (!sch || !build || k === null || k >= total) {
    captionEl.innerHTML = '';
    barsEl.innerHTML = '';
    return;
  }
  captionEl.innerHTML = renderStepCaption(sch, Math.floor(k), build.regions, drawing.palette);
  barsEl.innerHTML = renderSchedule(sch, Math.floor(k), build.regions, drawing.palette);
}

progressEl.oninput = () => {
  const sch = ensureSchedule();
  if (!sch) return;
  const v = +progressEl.value;
  weaving.k = v >= 1000 ? null : (v / 1000) * sch.stepCount;
  weaving.playing = false;
  applyProgress();
  updateWeaveUi(true);
};
const speedOf = (v: number) => Math.round(2 * Math.pow(10, (v / 1000) * 3)); // 2 .. 2000 steps/s
speedEl.oninput = () => {
  weaving.stepsPerSec = speedOf(+speedEl.value);
  speedOut.textContent = `${weaving.stepsPerSec} 步/s`;
};
speedEl.oninput(new Event('input'));
playBtn.onclick = () => {
  const sch = ensureSchedule();
  if (!sch) return;
  if (!weaving.playing && (weaving.k === null || weaving.k >= sch.stepCount)) weaving.k = 0;
  weaving.playing = !weaving.playing;
  applyProgress();
  updateWeaveUi(true);
};
modeBtns.forEach((b) => (b.onclick = () => {
  weaving.mode = b.dataset.mode as 'regions' | 'rows';
  schedule = null;
  ensureSchedule();
  applyProgress(true);
  updateWeaveUi(true);
}));

function syncWeave(): void {
  const on: Record<string, boolean> = { backlit: toggles.backlit, flipped: toggles.flipped, slits: view.showSlits, rotate: anim.autoRotate };
  weaveBtns.forEach((b) => b.classList.toggle('on', on[b.dataset.t!]));
}
weaveBtns.forEach((b) => {
  b.onclick = () => {
    const t = b.dataset.t!;
    if (t === 'backlit') toggles.backlit = !toggles.backlit;
    if (t === 'flipped') {
      toggles.flipped = !toggles.flipped;
      // Turn over: orbit half a turn round the vertical axis.
      flipYaw = (flipYaw ?? orbit.yaw) + Math.PI;
    }
    if (t === 'slits') view.showSlits = !view.showSlits;
    if (t === 'rotate') anim.autoRotate = !anim.autoRotate;
    syncWeave();
    dirty = true;
  };
});

const stageBtns = [...document.querySelectorAll<HTMLButtonElement>('#stages button')];
stageBtns.forEach((b) => (b.onclick = () => setStage(b.dataset.stage as Stage)));
function setStage(s: Stage): void {
  stage = s;
  document.body.dataset.stage = s;
  stageBtns.forEach((b) => b.classList.toggle('on', b.dataset.stage === s));
  drawPanel.el.hidden = s !== 'draw';
  grid.el.hidden = s !== 'tech';
  weavePanel.hidden = s !== 'weave';
  if (s !== 'weave') annos.clear();
  if (s !== 'weave') {
    toggles.flipped = false;
    flipYaw = null;
    weaving.playing = false;
    applyProgress(true); // finished cloth outside the weave stage
  } else {
    ensureSchedule();
    ensureTails();
    applyProgress(true); // the schedule may have changed while away
    Object.assign(orbit, fitOrbitNow());
    updateWeaveUi(true);
  }
  hover = null;
  uploadHilite();
  updateGrid();
  syncWeave();
  updateCursor();
  Object.assign(cam, fit());
  dirty = true;
}
function updateCursor(): void {
  canvas.dataset.cursor = stage === 'draw' ? draw.tool : stage === 'tech' ? 'pick' : 'grab';
}

// ---- Image drafts ----
function useImage(img: RGBAImage, name: string): void {
  const g = gridSize(img.width, img.height, expert.warps, ROW_RATIO_DEFAULT, MAX_WARPS, MAX_ROWS);
  let d: Drawing;
  try {
    d = drawingFromImage(img, g.warps, g.rows, expert.imageColours, expert.seed);
  } catch (err) {
    toast(`Image failed: ${(err as Error).message}`);
    return;
  }
  replaceDrawing(d, `${name}  ${img.width}×${img.height} → ${d.palette.length / 3} 色`);
}
attachImageDrop(document.getElementById('drop')!, useImage, toast);

// ---- Pointer ----
let space = false;
let stroke: { snap: Snap; w: number; r: number } | null = null;
let down: { x: number; y: number } | null = null;

attachCameraControls(canvas, cam, fit, () => (dirty = true), (e) => stage !== 'draw' || space || e.button !== 0, () => stage !== 'weave');
attachOrbitControls(canvas, orbit, surface, fitOrbitNow, () => stage === 'weave', () => (dirty = true));

function applyTool(w: number, r: number): void {
  const color = draw.tool === 'eraser' ? 0 : draw.color;
  paintDisc(drawing, w, r, draw.brush - 1, color);
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || space) return;
  if (stage === 'tech') {
    down = { x: e.offsetX, y: e.offsetY };
    return;
  }
  if (stage !== 'draw') return;
  const c = cellAt(e);
  if (!c) return;
  const i = c.r * drawing.warps + c.w;
  if (draw.tool === 'eyedropper') {
    draw.color = drawing.cells[i];
    draw.tool = 'brush';
    drawPanel.sync();
    updateCursor();
    return;
  }
  if (draw.tool === 'fill') {
    const s = snap();
    if (floodFill(drawing, c.w, c.r, draw.color)) {
      pushUndo(s);
      commitDrawing();
    }
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  stroke = { snap: snap(), w: c.w, r: c.r };
  applyTool(c.w, c.r);
  uploadDraftCells();
});
canvas.addEventListener('pointermove', (e) => {
  const c = cellAt(e);
  if (stroke && c) {
    // Fill the gap between pointer events so fast strokes stay continuous.
    for (const [w, r] of strokeCells(stroke.w, stroke.r, c.w, c.r)) applyTool(w, r);
    stroke.w = c.w;
    stroke.r = c.r;
    uploadDraftCells();
  }
  if (stage === 'tech' && !down) {
    const h = pick(e);
    if (!sameSel(h, hover)) {
      hover = h;
      uploadHilite();
    }
  }
  if (build && c) {
    renderHover(build, c.w, c.r);
  } else renderHover(null, -1, -1);
});
const endStroke = () => {
  if (!stroke) return;
  const changed = stroke.snap.d.cells.some((v, i) => v !== drawing.cells[i]);
  if (changed) {
    pushUndo(stroke.snap);
    commitDrawing();
  }
  stroke = null;
};
canvas.addEventListener('pointerup', (e) => {
  endStroke();
  if (stage === 'tech' && down) {
    const moved = Math.hypot(e.offsetX - down.x, e.offsetY - down.y);
    down = null;
    if (moved < 5) {
      const s = pick(e);
      selection = sameSel(s, selection) ? null : s;
      uploadHilite();
      updateGrid();
    }
  }
});
canvas.addEventListener('pointercancel', () => {
  endStroke();
  down = null;
});
canvas.addEventListener('pointerleave', () => {
  renderHover(null, -1, -1);
  if (hover) {
    hover = null;
    uploadHilite();
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (exporting) return; // no stage changes or undo in the middle of an export
  if ((e.target as HTMLElement).closest('input, select, textarea')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod) return;
  if (e.key === ' ') {
    space = true;
    canvas.dataset.cursor = 'grab';
    e.preventDefault();
    return;
  }
  if (e.key === 'Escape' && selection) {
    selection = null;
    uploadHilite();
    updateGrid();
  }
  if (e.key === '1') setStage('draw');
  if (e.key === '2') setStage('tech');
  if (e.key === '3') setStage('weave');
  if (stage === 'draw') {
    const k = e.key.toLowerCase();
    if (k === 'b') drawPanel.setTool('brush');
    if (k === 'f') drawPanel.setTool('fill');
    if (k === 'e') drawPanel.setTool('eraser');
    if (k === 'i') drawPanel.setTool('eyedropper');
    if (e.key === '[' || e.key === ']') {
      draw.brush = Math.min(5, Math.max(1, draw.brush + (e.key === ']' ? 1 : -1)));
      drawPanel.sync();
    }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    space = false;
    updateCursor();
  }
});

// ---- Expert panel (lil-gui) ----
const gui = new GUI({ title: '专家 expert' });
gui.close();
const redraw = () => (dirty = true);
let timer = 0;
const later = () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => rebuild(false), 120);
};
const fEdge = gui.addFolder('缝与搭梭 slits & joins');
fEdge.add(expert, 'slitMinRun', 1, 3, 1).name('计数的最短缝 count slits ≥ rows').onChange(later);
fEdge.add(silk, 'slitWidth', 0, 0.6, 0.01).name('缝宽 slit width').onChange(redraw);
const reJoin = () => {
  // New join parameters apply to the global switch and every join override.
  if (assignments.defaultEdge.kind === 'join') assignments.defaultEdge = joinEdge();
  for (const [k, v] of assignments.edges) if (v.kind === 'join') assignments.edges.set(k, joinEdge());
  later();
};
fEdge.add(expert, 'joinInterval', 2, 24, 1).name('搭梭间隔 interval').onChange(reJoin);
fEdge.add(expert, 'joinMinLength', 0, 80, 1).name('只搭长缝 ≥ rows (0 = all)').onChange(reJoin);
const fTech = gui.addFolder('技法 techniques');
// Default for newly applied outlines; each boundary's own width is on the 九宫格 panel.
fTech.add(expert, 'outlineWidth', { '1': 1, '2': 2 }).name('新勾默认宽 new outline width');
fTech.add(expert, 'guanStep', 1, 8, 0.5).name('掼每级宽 guan step (warps)').onChange(() => {
  for (const [k, t] of assignments.regions) if (t.kind === 'guan') assignments.regions.set(k, { ...t, stepWidth: expert.guanStep });
  later();
});
const fCanvas = gui.addFolder('画布 canvas');
fCanvas.add(expert, 'warps', 40, MAX_WARPS, 1).name('经数 warps (new / import)');
fCanvas.add(expert, 'rows', 20, MAX_ROWS, 1).name('纬数 rows (new)');
fCanvas.add(expert, 'imageColours', 2, MAX_PALETTE_SIZE, 1).name('导入色数 import colours');
fCanvas.add(expert, 'seed', 1, 99, 1).name('k-means seed');
const fView = gui.addFolder('视图 view');
fView.add(view, 'showGrid').name('网格 grid').onChange(redraw);
fView.add(view, 'sourceMix', 0, 1, 0.01).name('画稿 drawing overlay').onChange(redraw);
fView.add({ reset: () => { Object.assign(cam, fit()); Object.assign(orbit, fitOrbitNow()); dirty = true; } }, 'reset').name('复位 fit view');
fView.add(shape, 'bend', 0, 1, 0.01).name('弯曲 bend').onChange(redraw);
fView.add(shape, 'wave', 0, 1, 0.01).name('起伏 ripple').onChange(redraw);
const fTails = gui.addFolder('背面线头 tails');
fTails.add(tailOpts, 'show').name('显示线头 show tails').onChange(redraw);
fTails.add(tailOpts, 'cap', 0, 60000, 500).name('线头上限 LOD cap').onFinishChange(() => {
  applyTailCap();
  if (build) renderStats(build, expert.slitMinRun, tailInfo());
  redraw();
});
const fSched = gui.addFolder('分区推进 scheduling');
const reSched = () => { schedule = null; if (stage === 'weave') { ensureSchedule(); applyProgress(true); } };
fSched.add(expert, 'riseMax', 1, 30, 1).name('高差上限 rise max (rows)').onChange(reSched);
fSched.add(expert, 'pocketMinW', 0, 12, 1).name('窄沟宽 pocket < warps').onChange(reSched);
fSched.add(expert, 'pocketMaxD', 1, 30, 1).name('窄沟深 pocket ≤ rows').onChange(reSched);
fSched.add(expert, 'sameColour').name('同色优先 same colour first').onChange(reSched);
const fLight = gui.addFolder('光 light');
fLight.add(silk, 'mode', ['silk', 'flat']).name('渲染 render').onChange(redraw);
fLight.add(silk, 'lightAzimuth', 0, 360, 1).name('方位 azimuth').onChange(redraw).listen();
fLight.add(silk, 'lightElevation', 5, 90, 1).name('高度 elevation').onChange(redraw);
fLight.add(anim, 'rotateSpeed', 1, 90, 1).name('转光 °/s');
fLight.add(silk, 'lightIntensity', 0, 3, 0.01).name('强度 intensity').onChange(redraw);
fLight.add(silk, 'ambient', 0, 1, 0.01).name('环境 ambient').onChange(redraw);
fLight.add(silk, 'sheen', 0, 3, 0.01).name('丝光 sheen').onChange(redraw);
fLight.add(silk, 'sheenShift', 0, 1, 0.01).name('瓣距 sheen shift').onChange(redraw);
fLight.add(silk, 'exposure', 0.2, 3, 0.01).name('曝光 exposure').onChange(redraw);
fLight.add(silk, 'backIntensity', 0.2, 6, 0.01).name('背光强度 back light').onChange(redraw);
const fThread = gui.addFolder('丝线 thread');
fThread.add(silk, 'picksPerRow', 1, 4, 1).name('每行纬数 picks/row').onChange(redraw);
fThread.add(silk, 'fibers', 3, 24, 1).name('丝数 filaments').onChange(redraw);
fThread.add(silk, 'relief', 0.1, 2, 0.01).name('起伏 relief').onChange(redraw);
fThread.add(silk, 'weftFill', 0.7, 1, 0.01).name('纬满 weft fill').onChange(redraw);
fThread.add(silk, 'twist', 0, 30, 0.5).name('捻角 twist °').onChange(redraw);
fThread.add(silk, 'dyeJitter', 0, 0.4, 0.005).name('染色不匀 dye jitter').onChange(redraw);
// Diagnostic for P0-01 (VIDEO-ANALYSIS): a contrasting warp shows the over/under crossings.
const warpHex = { warp: '#' + silk.warpColor.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('') };
fThread.addColor(warpHex, 'warp').name('经线色 warp colour').onChange((v: string) => {
  silk.warpColor = [1, 3, 5].map((k) => parseInt(v.slice(k, k + 2), 16) / 255) as [number, number, number];
  redraw();
});
for (const f of [fEdge, fTech, fCanvas, fView, fTails, fSched, fLight, fThread]) f.close();

// ---- Boot ----
function resize(): void {
  if (exporting) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    Object.assign(cam, fit());
    if (stage === 'weave') Object.assign(orbit, fitOrbitNow());
    dirty = true;
  }
}
window.addEventListener('resize', resize);
resize();
setSourceName('云纹示范 demo cloud (procedural)');
rebuild(true);
setStage('draw');

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const ease = (cur: number, target: number, rate: number) => {
    const d = target - cur;
    return Math.abs(d) < 1e-3 ? target : cur + d * Math.min(1, rate * dt);
  };
  const bTarget = toggles.backlit && stage === 'weave' ? 1 : 0;
  if (silk.backlight !== bTarget) {
    silk.backlight = ease(silk.backlight, bTarget, 5);
    dirty = true;
  }
  if (flipYaw !== null) {
    const step = (Math.PI / 1.1) * dt; // ~1.1 s per half turn
    const d = flipYaw - orbit.yaw;
    orbit.yaw = Math.abs(d) <= step ? flipYaw : orbit.yaw + Math.sign(d) * step;
    if (orbit.yaw === flipYaw) flipYaw = null;
    dirty = true;
  }
  if (flipYaw === null && stage === 'weave') {
    // 翻面 shows which side faces the viewer, also after orbiting by hand.
    const back = Math.cos(orbit.yaw) < 0;
    if (back !== toggles.flipped) {
      toggles.flipped = back;
      syncWeave();
    }
  }
  if (weaving.playing && stage === 'weave' && schedule) {
    weaving.k = (weaving.k ?? 0) + weaving.stepsPerSec * dt;
    if (weaving.k >= schedule.stepCount) {
      weaving.k = null;
      weaving.playing = false;
      updateWeaveUi(true);
    }
    applyProgress();
  }
  if (anim.autoRotate && stage === 'weave') {
    silk.lightAzimuth = (silk.lightAzimuth + anim.rotateSpeed * dt) % 360;
    dirty = true;
  }
  if (annos.active && stage === 'weave') annos.draw(now, (w, r, gap) => projectCell(w, r, gap));
  if (exporting) {
    requestAnimationFrame(frame);
    return;
  }
  if (dirty) {
    if (stage === 'weave') {
      renderer.render(cam, view, silk, { orbit, surface: surface(), stepK: currentStepK(), showTails: tailOpts.show });
    }
    else renderer.render(cam, view, { ...silk, mode: 'draft' }, undefined, [0.914, 0.89, 0.839]);
    dirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

