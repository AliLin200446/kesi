/**
 * KESI v2 shell: ① 画 draw → ② 织法 techniques (guided) → ③ 织 weave.
 * Everything on screen is derived from the Drawing + Assignments through
 * buildFromDrawing (weave/assemble.ts); the UI only edits those two.
 */
// First: in ?tour=1 its listeners must run before any other (tour/guard.ts).
import { releaseTour, TOUR, TOUR_LONG } from './tour/guard';
import GUI from 'lil-gui';
import type { Assignments, Drawing, Regions } from './contracts';
import { attachCameraControls, fitCamera, screenToCloth, type Camera } from './interact/camera';
import { attachOrbitControls, clothSurface, fitOrbit, orbitFrame, orbitPick, orbitRay, turnTo, type Orbit, type Surface } from './interact/orbit';
import { AnnotationLayer, pickAnnotations } from './ui/annotations';
import { canExportVideo, dataCardBlob, EXPORT_SIZES, download, exportImage, exportVideo, stillOrbit, type ExportHost, type ExportScene, type ExportSize, type ImageView } from './export/exporter';
import { buildSchedule, writeStepStates, type ScheduleResult } from './weave/schedule';
import { renderSchedule, renderStepCaption } from './ui/schedule-hud';
import { attachImageDrop, pickImage } from './interact/image-input';
import { Renderer, type LoomView, type SilkParams, type ViewOptions } from './render/renderer';
import { LoomRenderer, type LoomSceneFrame } from './render/loom-renderer';
import { loadLoom, proceduralLoom, type LoomSource } from './loom/geometry';
import { clothWorld, loomBasis, loomDims, type LoomDims, type V3 } from './loom/placement';
import { buildLoomTimeline, fellRows, loomFrameAt, type LoomFrame, type LoomTimeline } from './loom/timeline';
import { composeLoomScene } from './loom/scene';
import { loomVideoShot } from './export/video-script';
import { BRUSH_DEFAULT, DrawPanel, TOOLS, type DrawUI } from './ui/draw-panel';
import { Recede } from './ui/recede';
import { buildPacing, PACING, rateAt, type Pacing } from './loom/pacing';
import { drawScroll, scrollLayout } from './export/mount';
import { drawSeal, SEAL_SVG } from './ui/seal';
import { renderHover, renderStats, setSourceName, toast } from './ui/hud';
import { TechniqueGuide } from './ui/technique-guide';
import { GuideOverlay, type OverlayFrame } from './ui/guide-overlay';
import { DEBUG } from './ui/debug';
import { KIOSK } from './kiosk/mode';
import { beat, refresh } from './kiosk/watch';
import { applyChoice, BOUNDARY_CHOICES, choicePreview, currentChoice, guanApplies, guideTargets, REGION_CHOICES, targetAnchor, type ChoiceKey, type CloudPreview, type Target } from './weave/guide';
import { markSelection, pickAt, sameSelection, type Selection } from './interact/pick';
import { buildFromDrawing, emptyAssignments, remapAssignments, type DrawingBuild } from './weave/assemble';
import { packStateTexture } from './weave/build';
import { computeRuns } from './weave/runs';
import { computeTails, FuzzTimeline, packFuzz, selectTails, tailAppearSteps, tailInstances } from './weave/tails';
import { srgbToLinear } from './weave/color';
import { TAIL_CAP_DEFAULT } from './weave/craft-constants';
import type { Tail } from './contracts';
import {
  POCKET_MAX_D_DEFAULT,
  POCKET_MIN_W_DEFAULT,
  RISE_MAX_DEFAULT,
  GUAN_STEP_WIDTH_DEFAULT,
  JOIN_INTERVAL_DEFAULT,
  MAX_PALETTE_SIZE,
  MAX_ROWS,
  MAX_WARPS,
  QIANG_BAND_WIDTH_DEFAULT,
  OUTLINE_WIDTH_DEFAULT,
  VISUAL_WEFTS_PER_ROW,
  ROW_RATIO_DEFAULT,
  SLIT_MIN_RUN_DEFAULT,
  SLIT_WIDTH_DEFAULT,
  WARP_COLOR_SRGB,
} from './weave/craft-constants';
import { createDrawing, demoCloud, drawingFromImage, floodFill, floodMask, paintBrush, paintStroke } from './weave/drawing';
import { computeRegions } from './weave/regions';
import { guanDefaultColors } from './weave/guan';
import { gridSize, type RGBAImage } from './weave/resample';
import { paletteToLab } from './weave/techniques';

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
  picksPerRow: VISUAL_WEFTS_PER_ROW, // visual only; counts use PICKS_PER_ROW_DEFAULT
  fibers: 5,
  relief: 0.3, // 37.5% of the Phase 6 relief (0.8): a tight, smooth face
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
const draw: DrawUI = { tool: 'brush', brush: BRUSH_DEFAULT, color: 1 };
// Draw-stage pointer state (declared early: updateCursor runs during start-up).
const toolHint = document.getElementById('tool-hint')!;
const brushCursor = document.getElementById('brush-cursor')!;
let lastPointer: { x: number; y: number; inside: boolean } | null = null;
let hoverCell: { w: number; r: number } | null = null;
let fillHover = -1; // cell index the fill preview was computed for
let space = false;
let altWheel = 0; // accumulated ⌥-scroll for brush size

const cam: Camera = { cx: 0, cy: 0, scale: 1 };
// Weave stage: 3D orbit over the cloth, flat by default (SPEC §8.1).
const orbit: Orbit = { yaw: 0, pitch: 0, dist: 100, tx: 0, ty: 0, tz: 0, fov: 0.5 };
const shape = { bend: 0, wave: 0 }; // the cloth is stretched flat on the loom
const surface = (): Surface => ({ width: drawing.warps, height: drawing.rows * drawing.cellAspect, bend: shape.bend, wave: shape.wave });
const fitOrbitNow = (): Orbit => (loomUi.view === 'loom' ? loomOrbit() : offFit());
let flipYaw: number | null = null; // target yaw while turning over

// ---- The loom (Phase 7b): 织机上 on the loom / 下机 off the loom ----
const loomRenderer = new LoomRenderer(renderer.gl);
/** view: the chosen view; m: blend shown now (0 on the loom .. 1 off); follow: 跟随梭子. */
const loomUi = { view: 'loom' as 'loom' | 'off', m: 0, follow: false };
/** Idle (待机) first screen: see enterIdle. Declared early: the camera fit reads it. */
let idle = false;
/** ③ has woven the piece by itself to the end: the finish screen is up. */
let finished = false;
/** A file picker is open (counts as someone being there). */
let fileDialogOpen = false;
let loomD: LoomDims | null = null;
let loomTl: LoomTimeline | null = null;
let loomTlFor: ScheduleResult | null = null;
let loomFocus: V3 | null = null;
let loomMinFell = 0; // lowest fell (rows) across the warps
/**
 * The loom dims for this frame: woven cloth rolls onto the cloth beam only
 * once it is well below the fell, so at the start of weaving the cloth is
 * flat and the warps meet it where it lies.
 */
function loomNow(): LoomDims | null {
  const d = ensureLoom();
  if (!d) return null;
  const wrap = Math.max(0, Math.min(d.wrapLen, loomMinFell * d.cellAspect - 0.12 * d.W));
  return wrap === d.wrapLen ? d : { ...d, wrapLen: wrap };
}
let loomMove: { from: Orbit; to: Orbit; m0: number; m1: number; t: number; dur?: number } | null = null;
let flipAfterMove = false;
let exportLoomSps: number | null = null; // fixed playback rate while a loom video renders
/** Warm, low evening light from the left (the reference's 夕照); behind the loom when backlit. Visual choice. */
const LOOM_LIGHT_SIDE: V3 = [-0.8, 0.42, 0.42];
const LOOM_LIGHT_BACK: V3 = [0.15, 0.38, -0.91];
const LOOM_LIGHT_COLOR: V3 = [1.35, 0.98, 0.62];
const LOOM_AMBIENT = 0.09;
/** Furthest the camera turns round the loom (radians); the back is seen off the loom. */
const LOOM_YAW_MAX = 1.2;

/**
 * The loom model: procedural by default. A modelled loom (binary glTF) can
 * replace it: `kesi.loadLoom('/models/loom.glb')` from the console or a
 * `?loom=<same-origin path>` in the address; it is fitted to the cloth width.
 */
let loomSource: LoomSource = { kind: 'procedural' };
{
  const q = new URLSearchParams(location.search).get('loom');
  if (q) {
    // Same origin only: a link must not pull someone else's model into the scene.
    try {
      const u = new URL(q, location.href);
      if (u.origin === location.origin) loomSource = { kind: 'glb', url: u.href };
    } catch {
      /* not a URL: keep the procedural loom */
    }
  }
}
function applyLoomSource(d: LoomDims): void {
  loomRenderer.setAsset(proceduralLoom(d));
  if (loomSource.kind === 'procedural') return;
  loadLoom(loomSource, d)
    .then((a) => {
      if (loomD === d) {
        loomRenderer.setAsset(a);
        dirty = true;
      }
    })
    .catch((err) => toast(`The loom model could not be loaded: ${(err as Error).message}`));
}
function ensureLoom(): LoomDims | null {
  if (!build) return null;
  const s = build.state;
  const H = s.rows * s.cellAspect;
  if (!loomD || loomD.W !== s.warps || loomD.H !== H) {
    loomD = loomDims(s.warps, H, s.cellAspect);
    applyLoomSource(loomD);
  }
  return loomD;
}
function loomTimeline(): LoomTimeline | null {
  if (!schedule || !build) return null;
  if (loomTlFor !== schedule) {
    loomTl = buildLoomTimeline(schedule, build.state.segments);
    loomTlFor = schedule;
  }
  return loomTl;
}
/** Steps per second the shuttles move at (0 = paused: full motion at the slider's phase). */
const loomSps = () => exportLoomSps ?? (weaving.playing ? weaving.stepsPerSec : 0);
function loomFrameNow(): LoomFrame | null {
  const tl = loomTimeline();
  if (!tl) return null;
  return loomFrameAt(tl, weaving.k ?? Infinity, loomSps());
}
const onLoom = () => stage === 'weave' && loomUi.m < 0.5;
function loomLight(backlight: number): V3 {
  const az = ((silk.lightAzimuth - 62) * Math.PI) / 180; // 转光 turns the side light round the room
  const s: V3 = [LOOM_LIGHT_SIDE[0] * Math.cos(az) + LOOM_LIGHT_SIDE[2] * Math.sin(az), LOOM_LIGHT_SIDE[1], -LOOM_LIGHT_SIDE[0] * Math.sin(az) + LOOM_LIGHT_SIDE[2] * Math.cos(az)];
  const v = s.map((x, i) => x + (LOOM_LIGHT_BACK[i] - x) * backlight) as V3;
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
/** The weaver's view: in front of the loom, a little above, looking down at the fell. */
function loomOrbit(vw = canvas.width, vh = canvas.height, insets = true): Orbit {
  const d = ensureLoom();
  if (!d) return offFit();
  const t = clothWorld(d, 0, d.W / 2, (d.H / d.cellAspect) * 0.62);
  const fov = (28 * Math.PI) / 180;
  // The whole loom in view, rack to cloth beam (dist found by eye at 16:10 and 16:9).
  const dist = 2.9 * Math.max(d.W, 0.8 * d.H) * Math.max(1, (vh / vw) * 1.4);
  const dpr = window.devicePixelRatio || 1;
  // Held sideways, a phone's first and finished screens are side by side, as on a wide one.
  const short = (idle || finished) && canvas.clientHeight < 480;
  const narrow = canvas.clientWidth < 760 && !short;
  // Idle: the loom stands to the right of the title.
  const idleView = idle && insets && !narrow;
  // Finished (③): the camera has stepped back; the loom stands left of the record card.
  const doneView = finished && insets && !narrow;
  const inL = idleView ? (short ? 0.5 : 0.4) * vw : doneView ? 0 : insets && !narrow ? 290 * dpr : 0;
  const inR = idleView ? 0.02 * vw : doneView ? 0.44 * vw : insets && !narrow ? 230 * dpr : 0;
  const [top, bottom] = narrow && insets ? narrowInsets().map((v) => v * dpr) : [0, 0];
  // Phones: rack to cloth beam is about 0.72 of the width; step back when the free height is less.
  const small = narrow && insets ? Math.max(1, (0.72 * vw) / Math.max(1, vh - top - bottom)) : 1;
  const dd = idleView ? dist * 1.05 : doneView ? dist * 2.0 : dist * small;
  const ppu = vh / (2 * dd * Math.tan(fov / 2));
  const pitch = doneView ? 0.42 : 0.5;
  // Phones: the loom stands in what the title, the record or the panel leave free.
  const dy = (top - bottom) / 2 / ppu; // along the camera's up
  return { yaw: idleView ? -0.12 : 0, pitch, dist: dd, tx: t[0] - (inL - inR) / 2 / ppu, ty: t[1] + dy * Math.cos(pitch), tz: t[2] - dy * Math.sin(pitch), fov };
}
/** Phones: css px kept free above and below the cloth: the first screen's words, the record card, or the panel. */
function narrowInsets(): [number, number] {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  // Measured, not a share of the height: on a small phone the words take more of it.
  return idle ? [document.querySelector('#idle .begin')!.getBoundingClientRect().bottom + 18, 44] : finished ? [h * 0.09 + 56, h * 0.22 + w * 0.55 + 20] : [104, h * 0.46 + 52];
}
/** Start the move to the loom or off it (1.6 s). */
function setLoomView(v: 'loom' | 'off'): void {
  if (loomUi.view === v && !loomMove) return;
  loomUi.view = v;
  if (v === 'loom') {
    toggles.flipped = false; // the loom shows the face; the back is seen off the loom
    flipAfterMove = false;
  }
  const to = v === 'loom' ? loomOrbit() : offFit();
  loomMove = { from: { ...orbit }, to, m0: loomUi.m, m1: v === 'loom' ? 0 : 1, t: 0 };
  flipYaw = null;
  syncWeave();
  syncSteps(); // 'On the loom' / 'Off the loom'
}
const offFit = (): Orbit => {
  // Css px kept free: the step bar above, the view bar below, the panel, and on
  // the finished screen the record card, so none of them ever lies on the cloth.
  const d = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const short = (idle || finished) && h < 480; // a phone held sideways: side by side
  const narrow = w < 760 && !short;
  const [l, r, t, b] = narrow
    ? [16, 16, ...narrowInsets()]
    : short ? (idle ? [w * 0.52, 16, 16, 40] : [16, w * 0.46, 56, 16])
    : idle ? [Math.max(w * 0.4, w * 0.09 + 420), w * 0.05, 56, 76]
      : finished ? [36, w * 0.04 + Math.min(w * 0.38, 640) + 40, 76, 72]
      : [352, 210, 72, 72];
  const k = Math.min(1, (0.7 * h) / (t + b)); // whatever is kept free, the cloth keeps some of the height
  return fitOrbit(surface(), canvas.width, canvas.height, l * d, r * d, t * k * d, b * k * d);
};
/** Turn the cloth (off the loom: in place, whatever the panels leave free). */
function setYaw(yaw: number): void {
  if (loomUi.m < 1) orbit.yaw = yaw;
  else turnTo(orbit, yaw, offFit());
}
const lerpOrbit = (a: Orbit, b: Orbit, e: number): Orbit => {
  let dy = b.yaw - a.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  const l = (x: number, y: number) => x + (y - x) * e;
  return { yaw: a.yaw + dy * e, pitch: l(a.pitch, b.pitch), dist: a.dist * Math.pow(b.dist / a.dist, e), tx: l(a.tx, b.tx), ty: l(a.ty, b.ty), tz: l(a.tz, b.tz), fov: l(a.fov, b.fov) };
};
/** The scene around the cloth for one frame (undefined off the loom). */
function loomViewFor(o: Orbit, sp: SilkParams, lf: LoomFrame | null, vw = canvas.width, vh = canvas.height): LoomView | undefined {
  const d = loomNow();
  if (!d || !build || loomUi.m >= 1) return undefined;
  const light = loomLight(sp.backlight);
  const lc = LOOM_LIGHT_COLOR.map((x) => x * sp.lightIntensity) as V3;
  const fr = orbitFrame(o, vw / vh);
  const pal = new Float32Array(build.state.paletteSize * 3);
  for (let i = 0; i < pal.length; i++) pal[i] = srgbToLinear(build.state.palette[i] / 255);
  const sc = lf ? composeLoomScene(d, loomUi.m, loomTimeline(), lf, pal) : { draws: [], wefts: [], focus: null };
  loomFocus = sc.focus;
  const f: LoomSceneFrame = {
    viewProj: fr.viewProj, eye: fr.eye as V3, pxScale: vh / (2 * Math.tan(o.fov / 2)), yaw: o.yaw, pitch: o.pitch,
    dims: d, m: loomUi.m, light, lightColor: lc, ambient: LOOM_AMBIENT, exposure: sp.exposure,
    warpColor: sp.warpColor.map(srgbToLinear) as V3, parity: lf?.parity ?? 0, open: lf?.open ?? 0.25,
    draws: sc.draws, wefts: sc.wefts, clear: [0.0155, 0.0155, 0.018], backlight: sp.backlight,
  };
  return { dims: d, m: loomUi.m, light, lightColor: lc, ambient: LOOM_AMBIENT, background: () => loomRenderer.background(f, vw, vh), after: () => loomRenderer.scene(f) };
}
/** World point on the warp sheet under a device pixel (zoom towards it on the loom). */
function loomPick(px: number, py: number): V3 | null {
  const d = loomNow();
  if (!d) return null;
  const B = loomBasis(d, loomUi.m);
  const { origin, dir } = orbitRay(orbit, px, py, canvas.width, canvas.height);
  const dn = dir[0] * B.Z[0] + dir[1] * B.Z[1] + dir[2] * B.Z[2];
  if (Math.abs(dn) < 1e-6) return null;
  const t = ((B.O[0] - origin[0]) * B.Z[0] + (B.O[1] - origin[1]) * B.Z[1] + (B.O[2] - origin[2]) * B.Z[2]) / dn;
  return t > 0 ? [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t] : null;
}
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
  // Only the techniques changed: the same places exist, so ② stays on the
  // place that changed. A different pattern clears the selection.
  const samePattern = !resized && s.d.cells.every((v, i) => v === drawing.cells[i]);
  drawing = s.d;
  assignments = s.a;
  regions = computeRegions(drawing.cells, drawing.warps, drawing.rows);
  hover = null;
  if (!samePattern) selection = null;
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
/** ② the right column's share of the width (wide screens); style.css #guide matches. */
const GUIDE_COLUMN = 0.35;
const extent = () => ({ width: drawing.warps, height: drawing.rows * drawing.cellAspect });
const fit = () => {
  const d = window.devicePixelRatio || 1;
  const narrow = canvas.clientWidth < 760;
  const l = narrow
    ? { left: 12, right: 12, top: stage === 'draw' ? 104 : 64, bottom: stage === 'tech' ? (guide.el.offsetHeight || 380) + 60 : canvas.clientHeight * 0.46 + (stage === 'draw' ? 56 : 12) } // ① leaves room for the step line above the sheet
    // Hung like a picture: centred, a little above the middle, room all round
    // (the panels recede, so the cloth need not dodge them).
    : stage === 'weave' ? { left: 250, right: 250, top: 70, bottom: 40 }
    // ② The cloth fills the left ~65%; the choices are the right column (35%).
    : stage === 'tech' ? { left: 56, right: canvas.clientWidth * GUIDE_COLUMN + 56, top: 84, bottom: 96 }
    : { left: 300, right: 300, top: 116, bottom: 170 };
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
  ensureLoom();
  tailRuns = computeRuns(b.state.segments).count; // cheap; the tails themselves are built in the weave stage
  if (stage === 'weave') ensureSchedule();
  uploadWithProgress();
  if (stage === 'weave') ensureTails();
  renderer.uploadSource(drawingImage(drawing));
  if (stage === 'draw') syncSteps(); // the step line depends on whether this is still the sample
  renderStats(b, expert.slitMinRun, tailInfo());
  uploadHilite();
  updateGrid();
  if (refit) Object.assign(cam, fit());
  dirty = true;
  const hooks = {
    build, drawing, regions, assignments, cam, view, silk, anim, toggles, expert, renderer, orbit, shape, weaving,
    schedule: () => schedule,
    loomUi, loomFocus: () => loomFocus,
    loadLoom: (url: string | null) => { loomSource = url ? { kind: 'glb', url } : { kind: 'procedural' }; if (loomD) applyLoomSource(loomD); }, loomFrame: () => loomFrameNow(), setLoomView,
    tailOpts, applyTailCap: () => { applyTailCap(); if (build) renderStats(build, expert.slitMinRun, tailInfo()); dirty = true; },
    // Debug only: renders what is on the loom now (no finished-cloth setup, no export guard).
    exportMounted: async (kind: ImageView = 'front', size: ExportSize = '1080p') => mountedBlob(await exportImage(exportHost, size, kind, 'off'), size, kind),
    exportBlob: (kind: ImageView | 'card', size: ExportSize = '1080p', scene: ExportScene = 'off') => kind === 'card' ? dataCardBlob({ build: build!, assignments, runs: tailRuns, slitMinRun: expert.slitMinRun }) : exportImage(exportHost, size, kind, scene),
    exportVideoBlob: (size: ExportSize = '1080p', scene: ExportScene = 'off') => exportVideo(exportHost, size, () => {}, new AbortController().signal, scene),
    loomVideoFrame: (t: number) => exportHost.renderLoom!(t, 0),
    rebuild, commitDrawing, setStage, useImage, select: (s: Selection) => { selection = s; uploadHilite(); updateGrid(); dirty = true; },
    choose: (key: ChoiceKey) => onChoose(key), markDirty: () => (dirty = true),
  };
  // Debug handles only in development; kesi.loadLoom(url) is documented (README) and stays.
  (window as unknown as { kesi: unknown }).kesi = import.meta.env.DEV ? hooks : { loadLoom: hooks.loadLoom };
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
    if (m.dropped) toast(m.dropped === 1 ? 'A technique was removed with its part of the pattern.' : 'Some techniques were removed with their parts of the pattern.');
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
    if (loomUi.m > 0 && loomUi.m < 1) return null;
    if (loomUi.m === 0) return null; // on the loom: no cell picking (the cloth is tilted, partly hidden)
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
/** Pointer in cell units (warps, rows), fractional and not clamped: 2D stages only. */
function cellPos(e: PointerEvent | MouseEvent): [number, number] {
  const dpr = window.devicePixelRatio || 1;
  // From client coordinates: coalesced events need not carry offsetX.
  const rc = canvas.getBoundingClientRect();
  const [x, y] = screenToCloth(cam, (e.clientX - rc.left) * dpr, (e.clientY - rc.top) * dpr, canvas.width, canvas.height);
  return [x, y / drawing.cellAspect];
}
/** Is a brush stamp at (x, y) close enough to the grid to paint anything? */
function stampTouches(x: number, y: number): boolean {
  const rad = Math.max(0.5, draw.brush / 2);
  return x > -rad && x < drawing.warps + rad && y > -rad / drawing.cellAspect && y < drawing.rows + rad / drawing.cellAspect;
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
    if (selection?.kind === 'boundary') spotlightBand(mask, selection.id);
    markSelection(mask, regions, drawing.warps, selection, 255);
  }
  renderer.uploadHilite(mask, drawing.warps, drawing.rows);
  dirty = true;
  // A rebuild (undo, redo, fill) cleared the mask: redraw the fill preview.
  if (stage === 'draw' && fillHover !== -1) {
    fillHover = -1;
    updateFillPreview();
  }
}

/**
 * ② spotlight for a boundary: keep lit (value 210, no tint or line) the cells
 * of its two regions within a 戗 band of the edge, where a choice for it
 * changes the cloth; the edge itself is marked 255 on top.
 */
function spotlightBand(mask: Uint8Array, id: number): void {
  const b = regions.boundaries[id];
  if (!b) return;
  const { warps, rows } = drawing;
  const q = (assignments.boundaries.get(id) ?? []).find((t) => t.kind === 'qiang') as { bandWidth: number } | undefined;
  const reach = Math.max(4, q?.bandWidth ?? QIANG_BAND_WIDTH_DEFAULT);
  const gaps = warps - 1;
  const rid = regions.regionId;
  const lit = (w: number, r: number) => {
    if (w < 0 || w >= warps || r < 0 || r >= rows) return;
    const i = r * warps + w;
    if ((rid[i] === b.a || rid[i] === b.b) && mask[i] < 210) mask[i] = 210;
  };
  for (const e of b.vEdges) {
    const r = Math.floor(e / gaps), g = e - r * gaps;
    for (let dr = -1; dr <= 1; dr++) for (let dw = -reach; dw <= reach + 1; dw++) lit(g + dw, r + dr);
  }
  for (const e of b.hEdges) {
    const r = Math.floor(e / warps), w = e - r * warps;
    for (let dr = -2; dr <= 3; dr++) for (let dw = -2; dw <= 2; dw++) lit(w + dw, r + dr);
  }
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
// ---- ② guided choice (weave/guide.ts, ui/technique-guide.ts) ----
/** The places the guide asks about, for the current regions. */
let guideList: Target[] = [];
let guideFor: Regions | null = null;
/** The stacked guide's last height (narrow screens), to refit when it changes. */
let guideH = 0;
/** The undo stack's depth on entering ②: ② Undo goes no further back (① strokes stay). */
let techUndoFloor = 0;
const choiceParams = () => ({ guanStep: expert.guanStep, outlineWidth: expert.outlineWidth, join: joinEdge() });
let previewCache: { key: string; map: Map<ChoiceKey, CloudPreview> } | null = null;
/** The sample cloud woven with every choice, by the real build; rebuilt when the parameters change. */
function guidePreviews(): Map<ChoiceKey, CloudPreview> {
  const p = choiceParams();
  const key = `${JSON.stringify(p)}|${expert.slitMinRun}`;
  if (previewCache?.key !== key) {
    const map = new Map<ChoiceKey, CloudPreview>();
    for (const c of [...REGION_CHOICES, ...BOUNDARY_CHOICES]) map.set(c.key, choicePreview(c.key, p, expert.slitMinRun));
    previewCache = { key, map };
  }
  return previewCache.map;
}
/** Where each place's leader line starts, in cell units (weave/guide.ts targetAnchor); per regions. */
let anchors = new Map<string, [number, number] | null>();
const placeKey = (t: Target) => `${t.kind}:${t.id}`;
function anchorOf(t: Target): [number, number] | null {
  const k = placeKey(t);
  if (!anchors.has(k)) anchors.set(k, targetAnchor(regions, drawing.warps, drawing.rows, t, drawing.cellAspect));
  return anchors.get(k)!;
}
function syncGuideList(): void {
  if (guideFor === regions) return;
  guideFor = regions;
  anchors = new Map();
  guideList = guideTargets(regions);
  // New regions (a redrawn pattern, undo across a drawing change): the old place may be gone.
  if (selection && !(selection.kind === 'region' ? regions.regions[selection.id] : regions.boundaries[selection.id])) selection = null;
}
const guideIndex = () => (selection ? guideList.findIndex((t) => t.kind === selection!.kind && t.id === selection!.id) : -1);
function onChoose(key: ChoiceKey): void {
  if (!selection || currentChoice(assignments, selection) === key) return;
  pushUndo();
  applyChoice(assignments, regions, drawing.palette, selection, key, choiceParams());
  rebuild(false);
}
function guideStep(d: -1 | 1): void {
  syncGuideList();
  const i = guideIndex();
  selection = guideList[i < 0 ? 0 : Math.max(0, Math.min(guideList.length - 1, i + d))] ?? null;
  uploadHilite();
  updateGrid();
}
function updateGrid(): void {
  syncGuideList();
  // ② always has a place highlighted: the first one the guide asks about.
  if (stage === 'tech' && !selection && guideList.length) {
    selection = guideList[0];
    uploadHilite();
  }
  const t = selection;
  view.spotlight = stage === 'tech' && !!t; // nothing to ask about: nothing dimmed
  dirty = true;
  const list = t?.kind === 'boundary' ? assignments.boundaries.get(t.id) ?? [] : [];
  const rt = t?.kind === 'region' ? assignments.regions.get(t.id) : undefined;
  guide.update({
    target: t,
    index: guideIndex(),
    total: guideList.length,
    current: t ? currentChoice(assignments, t) : null,
    colors: selectionColors(),
    palette: drawing.palette,
    previews: stage === 'tech' ? guidePreviews() : null,
    defaultEdge: assignments.defaultEdge.kind,
    outlineWidth: (list.find((x) => x.kind === 'outline') as { width: 1 | 2 } | undefined)?.width ?? null,
    qiang: (list.find((x) => x.kind === 'qiang') as { bandWidth: number; tooth: number } | undefined) ?? null,
    guan: rt?.kind === 'guan' ? rt.colors : null,
    horizontalOnly: t?.kind === 'boundary' && regions.boundaries[t.id].vEdges.length === 0,
    guanOk: t?.kind === 'region' && guanApplies(regions, t.id),
    canUndo: undoStack.length > techUndoFloor, // only ② choices, not ① strokes
  });
  // Narrow screens stack the guide under the cloth: when its height changes, refit so they do not overlap.
  if (stage === 'tech' && canvas.clientWidth < 760 && guide.el.offsetHeight !== guideH) {
    guideH = guide.el.offsetHeight;
    Object.assign(cam, fit());
  }
}
/** Cell units (warp, row; row 0 at the bottom) to css px on screen, for the 2D stages. */
function cellToCss(w: number, r: number): [number, number] {
  const dpr = window.devicePixelRatio || 1;
  const rc = canvas.getBoundingClientRect();
  return [
    ((w - cam.cx) * cam.scale + canvas.width / 2) / dpr + rc.left,
    (canvas.height / 2 - (r * drawing.cellAspect - cam.cy) * cam.scale) / dpr + rc.top,
  ];
}
/** Each dot's accessible name tells it apart from the others (screen readers only). */
const placeLabel = (t: Target) =>
  `Ask about ${t.kind === 'region' ? 'a block' : 'a boundary'}, place ${guideList.findIndex((x) => x.kind === t.kind && x.id === t.id) + 1} of ${guideList.length}`;
/** ② what the overlay shows now: the place asked about, the other places, where the line ends. */
function overlayFrame(): OverlayFrame {
  const cur = selection;
  const ca = cur ? anchorOf(cur) : null;
  const lr = guide.labelEl.getBoundingClientRect();
  return {
    current: cur && ca ? { key: placeKey(cur), at: cellToCss(ca[0], ca[1]), label: placeLabel(cur) } : null,
    others: guideList
      .filter((t) => !cur || placeKey(t) !== placeKey(cur))
      .flatMap((t) => {
        const a = anchorOf(t);
        return a ? [{ key: placeKey(t), at: cellToCss(a[0], a[1]), label: placeLabel(t) }] : [];
      }),
    end: lr.width ? [lr.left - 12, lr.top + lr.height / 2] : null,
    maxX: guide.el.getBoundingClientRect().left,
  };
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
        updateCursor();
        return;
      }
    }
    if (n >= MAX_PALETTE_SIZE) {
      toast(`At most ${MAX_PALETTE_SIZE} threads.`);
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
  onDemo: () => replaceDrawing(demoCloud(expert.warps, expert.rows), 'sample cloud'),
  onBlank: () => replaceDrawing(createDrawing(expert.warps, expert.rows), 'blank'),
  onImage: () => {
    fileDialogOpen = true; // a visitor choosing a file is still here
    pickImage(useImage, toast, () => (fileDialogOpen = false));
  },
  onUndo: undo,
  onRedo: redo,
});
drawPanel.setPalette(drawing.palette);
drawPanel.setHistory(false, false);

const guide = new TechniqueGuide(document.body, {
  onChoose,
  onStep: guideStep,
  onUndo: () => { if (undoStack.length > techUndoFloor) undo(); },
  onDefaultEdge: (k) => {
    if (assignments.defaultEdge.kind === k) return;
    pushUndo();
    assignments.defaultEdge = k === 'slit' ? { kind: 'slit' } : joinEdge();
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
      toast('Not enough in-between threads on the palette for that many shades.');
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
});

// ② leader line, dots and magnifier. A dot asks about its place.
const guideOverlay = new GuideOverlay(document.body, (key) => {
  const t = guideList.find((x) => placeKey(x) === key);
  if (!t) return;
  selection = t;
  uploadHilite();
  updateGrid();
}, () => (dirty = true));
guide.el.addEventListener('scroll', () => (dirty = true), { passive: true }); // the line follows the label
// Phones: the choices grow when Fine-tune opens; the cloth makes room.
guide.el.addEventListener('toggle', () => {
  if (stage !== 'tech' || canvas.clientWidth >= 760) return;
  Object.assign(cam, fit());
  dirty = true;
}, { capture: true });
// Weave the ② pictures while the browser is idle, so the first visit to ② does not wait for them.
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500)))(() => guidePreviews());

// Weave stage controls: a quiet album leaf. 通经断纬 stands as the spine;
// three groups (View, Weaving, Keep) under small headings, set apart by fine
// rules; every option is a line of text, the chosen one marked by a small
// vermilion dot (style.css, "③ panel").
const weavePanel = document.createElement('section');
weavePanel.className = 'panel weave';
weavePanel.innerHTML = `
  <div class="spine"><span class="zh" lang="zh">通经断纬</span><span class="pinyin">tongjing duanwei</span></div>
  <div class="leaf">
    <p class="gloss">continuous warp, discontinuous weft: each colour block has its own shuttles; slits open where colours meet</p>
    <section class="grp" aria-label="View">
      <h3>View</h3>
      <div class="pair"><button data-v="loom">On the loom</button><span class="bar" aria-hidden="true"></span><button data-v="off">Off the loom</button></div>
      <div class="opt"><button data-t="follow">Follow the shuttle</button></div>
    </section>
    <section class="grp" aria-label="Weaving">
      <h3>Weaving</h3>
      <div class="opt"><button class="playbtn">Pause</button></div>
      <div class="pair"><button class="mode on" data-mode="regions">By block</button><span class="bar" aria-hidden="true"></span><button class="mode" data-mode="rows">Row by row</button></div>
      <p class="mode-note">Each block waits only for the cloth beneath it.</p>
      <div class="line"><span class="lbl">Progress</span><input type="range" min="0" max="1000" step="1" value="1000" class="progress thin" aria-label="Progress"><output class="progress-out debug-only"></output></div>
      <div class="line"><span class="lbl">Speed</span><input type="range" min="0" max="1000" step="1" value="500" class="speed thin" aria-label="Speed"><output class="speed-out debug-only"></output></div>
      <p class="caption debug-only"></p>
      <div class="regionbars debug-only"></div>
    </section>
    <section class="grp export" aria-label="Keep">
      <h3>Keep</h3>
      <div class="opt"><button data-exp="front">Front</button></div>
      <div class="opt"><button data-exp="back">Back</button></div>
      <div class="opt"><button data-exp="backlit">Backlit</button></div>
      <div class="opt"><button class="exp-mount" aria-pressed="false">Hanging scroll</button></div>
      <div class="opt"><button data-exp="card">Record card</button></div>
      <div class="opt"><button data-exp="video">Video</button><span class="aside">Chrome only</span></div>
      <div class="pair size"><button data-size="1080p" aria-label="Size 1080p" aria-pressed="false">1080p</button><span class="bar" aria-hidden="true"></span><button data-size="4K" class="on" aria-label="Size 4K" aria-pressed="true">4K</button></div>
    </section>
  </div>`;
left.appendChild(weavePanel);
const weaveBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-t]')]; // panel (follow) and the view bar
const viewBtns = [...weavePanel.querySelectorAll<HTMLButtonElement>('[data-v]')];

// ---- Annotations (SPEC §5.3) ----
const annos = new AnnotationLayer(document.body);
/** Css px of an event's place (a cell, or for join / slit-long the gap after `warp`); null off screen or facing away. */
function projectCell(warp: number, row: number, gap = false): [number, number] | null {
  if (!build) return null;
  const s = build.state;
  const fr = orbitFrame(orbit, canvas.width / canvas.height);
  const sf = surface();
  const u = (warp + (gap ? 1 : 0.5)) / s.warps, v = (row + 0.5) / s.rows;
  const dn = loomUi.m < 1 ? loomNow() : null;
  if (dn) {
    const q = clothWorld(dn, loomUi.m, warp + (gap ? 1 : 0.5), row + 0.5);
    return projectWorld(fr.viewProj, q);
  }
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

function projectWorld(m: Float32Array, p: V3): [number, number] | null {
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
  render: (o, backlight) => {
    const m = loomUi.m;
    loomUi.m = 1;
    renderer.render(cam, view, { ...exportSilk, backlight }, { orbit: o, surface: surface(), stepK: Infinity, showTails: tailOpts.show });
    loomUi.m = m;
  },
  renderLoom: (t, backlight) => {
    const sp = { ...exportSilk, backlight };
    const sch = schedule;
    const w = canvas.width, h = canvas.height;
    const m0 = loomUi.m;
    let o = loomOrbit(w, h, false);
    if (t === null) {
      loomUi.m = 0;
      weaving.k = null;
    } else {
      const shot = loomVideoShot(t);
      loomUi.m = shot.m;
      weaving.k = shot.progress === null || !sch ? null : shot.progress * sch.stepCount;
      o.yaw = shot.yaw;
      o = lerpOrbit(o, stillOrbit(surface(), w, h, 'front'), shot.m);
    }
    applyProgress(t === null || t === 0);
    const lf = loomUi.m < 1 ? loomFrameNow() : null;
    renderer.render(cam, view, sp, { orbit: o, surface: surface(), stepK: Infinity, showTails: tailOpts.show, loom: loomViewFor(o, sp, lf, w, h) });
    loomUi.m = m0;
  },
};

/** When the export last moved on; on a stand, one that stops moving restarts the piece. */
let exportMoved = 0;
const EXPORT_STUCK_MS = 30_000;
/** Run an export on the finished cloth, covering the screen; restores the weaving state after. */
async function runExport(kind: ImageView | 'card' | 'video', size: ExportSize): Promise<void> {
  if (exporting || !build) return;
  exporting = true; // before any await: a second click must not start another export
  exportMoved = performance.now();
  if (kind === 'video' && !(await canExportVideo(size))) {
    exporting = false;
    toast('This browser cannot make the video. Please use Chrome.');
    return;
  }
  const saved = { k: weaving.k, playing: weaving.playing };
  exportSilk = { ...silk };
  const scene: ExportScene = loomUi.view === 'off' ? 'off' : 'loom'; // what the visitor is looking at
  const ac = new AbortController();
  const cover = document.createElement('div');
  cover.className = 'export-cover';
  cover.innerHTML = `<div>Exporting…</div><progress max="1" value="0"></progress><div class="exp-n debug-only"></div>${kind === 'video' ? '<button>Cancel</button>' : ''}`;
  cover.querySelector('button')?.addEventListener('click', () => ac.abort());
  document.body.appendChild(cover);
  const bar = cover.querySelector('progress')!, label = cover.querySelector('.exp-n')!;
  try {
    ensureSchedule();
    exportLoomSps = scene === 'loom' && schedule ? schedule.stepCount / 19 : null; // the loom video weaves the cloth in 19 s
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
        exportMoved = performance.now();
        label.textContent = `${f} / ${n} frames`;
      }, ac.signal, scene);
      download(blob, scene === 'loom' ? `kesi-loom-weaving-${size}.mp4` : `kesi-orbit-backlight-back-${size}.mp4`);
      toast('Video saved.');
      if (DEBUG) console.info(`video ${(blob.size / 1e6).toFixed(1)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    } else if (expMount && kind !== 'back') {
      // 立轴装裱: the cloth off the loom, face-on, mounted as a hanging scroll.
      download(await mountedBlob(await exportImage(exportHost, size, kind, 'off'), size, kind), `kesi-scroll-${kind}-${size}.png`);
    } else {
      const sc = kind === 'back' ? 'off' : scene;
      download(await exportImage(exportHost, size, kind, sc), `kesi-${sc === 'loom' ? 'loom-' : ''}${kind}-${size}.png`);
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') toast('Export cancelled.');
    else toast(`Export failed: ${(err as Error).message}`);
  } finally {
    cover.remove();
    weaving.k = saved.k;
    weaving.playing = saved.playing;
    exportSilk = silk;
    exportLoomSps = null;
    exporting = false;
    applyProgress(true);
    updateWeaveUi(true);
    resize(); // a window resize during the export was skipped
    dirty = true;
  }
}
let expSize: ExportSize = '4K';
let expMount = false; // the hanging scroll mount: off by default
const mountBtn = weavePanel.querySelector<HTMLButtonElement>('.exp-mount')!;
mountBtn.onclick = () => {
  expMount = !expMount;
  mountBtn.classList.toggle('on', expMount);
  mountBtn.setAttribute('aria-pressed', String(expMount));
};
const sizeBtns = [...weavePanel.querySelectorAll<HTMLButtonElement>('[data-size]')];
sizeBtns.forEach((b) => (b.onclick = () => {
  expSize = b.dataset.size as ExportSize;
  sizeBtns.forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
}));
/** The cloth's rectangle in a still of w × h px (face-on, off the loom). */
function clothRectPx(o: Orbit, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const fr = orbitFrame(o, w / h);
  const sf = surface();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i <= 8; i++)
    for (const [u, v] of [[i / 8, 0], [i / 8, 1], [0, i / 8], [1, i / 8]]) {
      const p = clothSurface(sf, u, v);
      const m = fr.viewProj;
      const cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      const px = ((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / cw * 0.5) * h;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  // A hair inside the edge, so none of the background shows in the mount.
  const ix = (x1 - x0) * 0.003, iy = (y1 - y0) * 0.003;
  return { x: Math.ceil(x0 + ix), y: Math.ceil(y0 + iy), w: Math.floor(x1 - x0 - 2 * ix), h: Math.floor(y1 - y0 - 2 * iy) };
}
async function mountedBlob(still: Blob, size: ExportSize, view: ImageView): Promise<Blob> {
  const [w, h] = EXPORT_SIZES[size];
  const r = clothRectPx(stillOrbit(surface(), w, h, view), w, h);
  const cloth = await createImageBitmap(still, r.x, r.y, r.w, r.h);
  const L = scrollLayout(r.w, r.h);
  const margin = Math.round(L.width * 0.08);
  const c = document.createElement('canvas'); // a page canvas: the page's fonts apply
  c.width = L.width + 2 * margin;
  c.height = L.height + 2 * margin;
  // Load the faces the canvas text needs (fonts.ready alone does not load unused faces).
  await Promise.all([
    document.fonts.load("300 40px 'Noto Serif SC'", '缂丝'),
    document.fonts.load("500 37px 'Noto Serif SC'", '缂丝'),
    document.fonts.load("20px 'Cormorant Garamond'", 'Kesi'),
  ]).catch(() => undefined);
  drawScroll(c.getContext('2d')!, cloth, L, margin, { zh: '缂丝', en: 'kesi · continuous warp, discontinuous weft' }, drawSeal);
  cloth.close();
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'));
}
weavePanel.querySelectorAll<HTMLButtonElement>('[data-exp]').forEach((b) =>
  b.addEventListener('click', () => void runExport(b.dataset.exp as ImageView | 'card' | 'video', expSize)),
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

// ---- ③ weaves itself (UX step 3): paced by loom/pacing.ts ----
// On arrival the piece is woven from the first pass, slowly at first, then
// faster, slowing at each key moment, in about 34 s; 加速到完成 finishes it
// in a few seconds. A hand on the progress, speed or order controls hands
// the weaving over to them (manual).
const director = { on: false, pacing: null as Pacing | null, rush: 0 };
function startDirected(): void {
  const sch = ensureSchedule();
  if (!sch) return;
  closeFinish();
  director.pacing = buildPacing(sch.stepCount, sch.events);
  director.on = true;
  director.rush = 0;
  annos.clear();
  weaving.k = 0;
  weaving.playing = true;
  speedOut.textContent = 'Auto';
  applyProgress(true);
  updateWeaveUi(true);
  syncViewbar();
}
function endDirected(): void {
  if (!director.on) return;
  director.on = false;
  director.rush = 0;
  weaving.stepsPerSec = speedOf(+speedEl.value);
  speedOut.textContent = speedText();
  syncViewbar();
}
/** 加速到完成: what is left takes PACING.finishSeconds. */
function rushToEnd(): void {
  const sch = schedule;
  if (KIOSK && sch && !director.on) {
    // On a stand the button is always there, also after a hand on the progress or speed.
    if (weaving.k === null) return showFinish();
    director.pacing = buildPacing(sch.stepCount, sch.events);
    director.on = true;
    speedOut.textContent = 'Auto';
  }
  if (!director.on || !sch || weaving.k === null || !director.pacing) return;
  if (!weaving.playing) weaving.playing = true;
  if (director.rush) return; // pressed again: it is already on its way
  director.rush = Math.max((sch.stepCount - weaving.k) / PACING.finishSeconds, rateAt(director.pacing, weaving.k));
  syncViewbar();
}

// ---- View bar (③): what the cloth shows now, and its four switches ----
const viewbar = document.getElementById('viewbar')!;
const vbStatus = viewbar.querySelector<HTMLButtonElement>('.status')!;
const vbRush = viewbar.querySelector<HTMLButtonElement>('.rush')!;
let vbOpen = false, vbTimer = 0;
const vbToggles = viewbar.querySelector<HTMLElement>('.toggles')!;
vbToggles.inert = true; // hidden switches take no focus
function setViewbarOpen(on: boolean): void {
  vbOpen = on;
  viewbar.classList.toggle('open', on);
  vbToggles.inert = !on;
  vbStatus.setAttribute('aria-expanded', String(on));
}
vbStatus.onclick = () => setViewbarOpen(!vbOpen);
vbRush.onclick = () => rushToEnd();
viewbar.addEventListener('pointerleave', () => {
  clearTimeout(vbTimer);
  vbTimer = window.setTimeout(() => setViewbarOpen(false), 1200); // put away when not in use
});
viewbar.addEventListener('pointerenter', () => clearTimeout(vbTimer));
viewbar.addEventListener('focusout', (e) => {
  if (!viewbar.contains(e.relatedTarget as Node | null)) setViewbarOpen(false);
});
function syncViewbar(): void {
  const parts = [
    toggles.flipped ? 'Back' : 'Front',
    toggles.backlit ? 'Held to the light' : 'Lit from the front',
  ];
  if (view.showSlits) parts.push('Slits marked');
  if (anim.autoRotate) parts.push('Light turning');
  vbStatus.innerHTML = parts.join('<i>·</i>');
  vbRush.hidden = finished || (!KIOSK && !(director.on && !director.rush));
}

// ---- Finish screen (UX step 3) ----
const finishEl = document.getElementById('finish')!;
finishEl.querySelector('.seal')!.innerHTML = SEAL_SVG;
const finishImg = finishEl.querySelector<HTMLImageElement>('.card img')!;
let finishUrl = '';
let cardBlob: Blob | null = null;
let cardPromise: Promise<Blob> | null = null;
function showFinish(): void {
  if (!build || finished) return;
  finished = true;
  ensureTails();
  const inp = { build, assignments, runs: tailRuns, slitMinRun: expert.slitMinRun };
  cardPromise = dataCardBlob(inp);
  void cardPromise.then((b) => {
    if (!finished) return;
    cardBlob = b;
    if (finishUrl) URL.revokeObjectURL(finishUrl);
    finishUrl = URL.createObjectURL(b);
    finishImg.src = finishUrl;
  });
  // The camera steps back slowly; the words and the card fade in as it settles.
  // A move already under way (on or off the loom) still ends where it was going;
  // a turn-over under way gives way to it (else it would go on turning afterwards).
  flipYaw = null;
  flipAfterMove = false;
  loomMove = { from: { ...orbit }, to: fitOrbitNow(), m0: loomUi.m, m1: loomMove ? loomMove.m1 : loomUi.m, t: 0, dur: 3.2 };
  document.body.classList.add('finished');
  recede.reveal(); // the panels step aside for the cloth and its record
  syncInert();
  dirty = true;
}
/** Close the finish screen; in ③ the camera eases back from where it stepped away to. */
function closeFinish(moveBack = true): void {
  if (!finished) return;
  finished = false;
  cardBlob = null;
  cardPromise = null;
  finishImg.removeAttribute('src'); // the next finish never shows this card
  if (finishUrl) URL.revokeObjectURL(finishUrl);
  finishUrl = '';
  document.body.classList.remove('finished');
  recede.reveal();
  if (moveBack && stage === 'weave') loomMove = { from: { ...orbit }, to: fitOrbitNow(), m0: loomUi.m, m1: loomMove ? loomMove.m1 : loomUi.m, t: 0 };
  syncInert();
  syncViewbar();
}
finishEl.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((b) => (b.onclick = async () => {
  const f = b.dataset.f;
  if (f === 'image') void runExport('front', expSize);
  else if (f === 'video') void runExport('video', '1080p'); // 4K would keep the stand busy for minutes
  else if (f === 'card' && cardPromise) download(await cardPromise, 'kesi-weaving-record.png'); // waits if not ready yet
  else if (f === 'again') {
    closeFinish(); // the camera eases back while the weave begins
    startDirected();
  } else if (f === 'share') {
    const file = cardBlob ? new File([cardBlob], 'kesi-weaving-record.png', { type: 'image/png' }) : null;
    const data = { title: '缂丝 kesi', text: 'My kesi, woven pass by pass.', url: location.origin + location.pathname };
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ ...data, files: [file] });
      else if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        toast('Link copied.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast('Could not share.');
    }
  }
}));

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
  // A rebuilt schedule (edits, expert settings) re-paces a weave in progress.
  if (director.on) director.pacing = buildPacing(schedule.stepCount, schedule.events);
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
  let k = sch && weaving.k !== null && weaving.k < sch.stepCount ? Math.floor(weaving.k) : -1;
  // On the loom a step's weft joins the cloth once the comb has beaten it.
  if (k >= 0 && sch && onLoom()) {
    const lf = loomFrameNow();
    if (lf) k = lf.texStep >= sch.stepCount ? -1 : lf.texStep;
  }
  if (!full && k === shownK) return;
  if (sch && k >= 0 && k > shownK && !exporting) {
    const from = shownK >= 0 ? shownK : k - 1;
    // Directed (③ weaves itself): only the key moments are named, as it slows for them.
    const ev = director.on && director.pacing
      ? director.pacing.keys.filter((m) => m.step > from && m.step <= k).map((m) => m.event)
      : pickAnnotations(sch.events, from, k, weaving.playing ? weaving.stepsPerSec : 40);
    // From the finished cloth (shownK < 0) only the step landed on is announced.
    annos.announce(ev, performance.now());
  }
  else if (k < shownK || k < 0) annos.clear();
  writeStepStates(packed, sch ?? { order: new Uint32Array(0), cellStart: new Uint32Array(0), cells: new Uint32Array(0) }, k, s.cellState, full || shownK < 0 ? -1 : shownK);
  shownK = k;
  renderer.uploadState(s, packed);
  if (stage === 'weave' && loomD) {
    const f = fellRows(packed, s.warps, s.rows);
    let lo = Infinity;
    for (let w = 0; w < f.length; w++) lo = Math.min(lo, f[w]);
    loomMinFell = Number.isFinite(lo) ? lo : 0;
    loomRenderer.uploadWarps(loomD, f);
  }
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
  // Step counts are data: shown only with ?debug=1 (the output is hidden otherwise).
  progressOut.textContent = k === null || !sch || k >= total ? 'done' : `${Math.floor(k)} / ${total}`;
  if (document.activeElement !== progressEl) progressEl.value = String(k === null || !total ? 1000 : Math.round((Math.min(k, total) / total) * 1000));
  playBtn.textContent = weaving.playing ? 'Pause' : k === null || k >= total ? 'Weave again' : 'Resume';
  modeBtns.forEach((b) => { b.classList.toggle('on', b.dataset.mode === weaving.mode); b.setAttribute('aria-pressed', String(b.dataset.mode === weaving.mode)); });
  modeNote.classList.toggle('shown', weaving.mode === 'regions'); // fades in only for By block
  // Schedule captions and region progress are the data layer (?debug=1).
  if (!DEBUG || !sch || !build || k === null || k >= total) {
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
  endDirected();
  closeFinish();
  applyProgress();
  updateWeaveUi(true);
};
// 0.5 .. 2000 steps/s: at the slow end each pass is shown in full (drop, shed, comb).
/** Steps per second are data (?debug=1); visitors see the slider only. */
const speedText = () => (DEBUG ? `${weaving.stepsPerSec} steps/s` : '');
const speedOf = (v: number) => {
  const x = 0.5 * Math.pow(4000, v / 1000);
  return x < 10 ? Math.round(x * 10) / 10 : Math.round(x);
};
speedEl.oninput = () => {
  if (director.on) endDirected();
  weaving.stepsPerSec = speedOf(+speedEl.value);
  speedOut.textContent = speedText();
};
speedEl.oninput(new Event('input'));
playBtn.onclick = () => {
  const sch = ensureSchedule();
  if (!sch) return;
  if (!weaving.playing && (weaving.k === null || weaving.k >= sch.stepCount)) {
    startDirected(); // from the start: paced again
    return;
  }
  weaving.playing = !weaving.playing;
  syncViewbar();
  applyProgress();
  updateWeaveUi(true);
};
modeBtns.forEach((b) => (b.onclick = () => {
  weaving.mode = b.dataset.mode as 'regions' | 'rows';
  endDirected();
  closeFinish();
  schedule = null;
  ensureSchedule();
  applyProgress(true);
  updateWeaveUi(true);
}));

function syncWeave(): void {
  const on: Record<string, boolean> = { backlit: toggles.backlit, flipped: toggles.flipped, slits: view.showSlits, rotate: anim.autoRotate, follow: loomUi.follow };
  weaveBtns.forEach((b) => {
    b.classList.toggle('on', on[b.dataset.t!]);
    b.setAttribute('aria-pressed', String(!!on[b.dataset.t!]));
  });
  viewBtns.forEach((b) => { b.classList.toggle('on', b.dataset.v === loomUi.view); b.setAttribute('aria-pressed', String(b.dataset.v === loomUi.view)); });
  weaveBtns.forEach((b) => b.dataset.t === 'follow' && (b.disabled = loomUi.view !== 'loom'));
  syncViewbar();
}
weaveBtns.forEach((b) => {
  b.onclick = () => {
    const t = b.dataset.t!;
    if (t === 'backlit') toggles.backlit = !toggles.backlit;
    if (t === 'follow') {
      loomUi.follow = !loomUi.follow;
      if (!loomUi.follow) setLoomViewCamera();
    }
    if (t === 'flipped' && loomUi.view === 'loom') {
      // The back cannot be seen on the loom: take the cloth off first.
      setLoomView('off');
      flipAfterMove = true;
    } else if (t === 'flipped') {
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

/** A hand on the camera ends the camera move; the cloth still finishes where it was going. */
function cancelLoomMove(): void {
  if (!loomMove) return;
  const wasOn = onLoom();
  loomUi.m = loomMove.m1;
  loomMove = null;
  flipAfterMove = false;
  if (wasOn !== onLoom()) applyProgress(true);
  syncWeave();
}
function setLoomViewCamera(): void {
  loomMove = { from: { ...orbit }, to: fitOrbitNow(), m0: loomUi.m, m1: loomUi.m, t: 0 };
}
viewBtns.forEach((b) => (b.onclick = () => setLoomView(b.dataset.v as 'loom' | 'off')));
const stageBtns = [...document.querySelectorAll<HTMLButtonElement>('#stages button')];
stageBtns.forEach((b) => (b.onclick = () => goStage(b.dataset.stage as Stage)));
const STAGE_ORDER: Stage[] = ['draw', 'tech', 'weave'];
/** Scene changes fade out, swap, fade in; FADE_MS matches the CSS --fade. */
const FADE_MS = 500;
let stageFade = 0;
function goStage(s: Stage, atSwap?: () => void): void {
  if (s === stage || stageFade) return;
  document.body.classList.add('fading');
  stageFade = window.setTimeout(() => {
    atSwap?.();
    setStage(s);
    document.body.classList.remove('fading');
    stageFade = 0;
  }, FADE_MS);
}

// ---- Step bar, the title beside the cloth, receding panels ----
const stepnav = document.getElementById('stepnav')!;
const stepSkip = stepnav.querySelector<HTMLButtonElement>('.skip')!;
const stepNext = stepnav.querySelector<HTMLButtonElement>('.next')!;
const vtitle = document.getElementById('vtitle')!;
const STEP_TEXT: Record<Stage, { en: string; next?: string; skip?: string }> = {
  // On phones ① keeps its step line on one line: at 320 px wide it has ~4 px to spare.
  draw: { en: 'Draw the pattern in threads', next: 'Next: choose how it is woven', skip: 'Use the sample' },
  tech: { en: 'Choose how each part is woven', next: 'Next: weave it', skip: 'Use the defaults and skip' },
  weave: { en: 'On the loom' },
};
/** ① still shows the sample cloud as it was loaded. */
let sampleRef: Drawing | null = null;
function isSample(): boolean {
  if (sampleRef?.warps !== drawing.warps || sampleRef.rows !== drawing.rows) sampleRef = demoCloud(drawing.warps, drawing.rows);
  const a = sampleRef.cells, b = drawing.cells;
  return a.every((v, k) => v === b[k]);
}
function syncSteps(): void {
  const i = STAGE_ORDER.indexOf(stage);
  stageBtns.forEach((b) => {
    const j = STAGE_ORDER.indexOf(b.dataset.stage as Stage);
    b.classList.toggle('done', j < i);
    if (j === i) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  const t = STEP_TEXT[stage];
  // The vertical title is always 缂丝 kesi; the stage line runs across beside it.
  vtitle.querySelector('.stage')!.textContent = stage === 'weave' && loomUi.view === 'off' ? 'Off the loom' : t.en;
  stepnav.hidden = !t.next;
  if (t.next && t.skip) {
    // With the sample untouched there is one thing to do next: use it (or draw on it).
    const sample = stage === 'draw' && isSample();
    stepNext.textContent = sample ? 'Use this pattern' : t.next;
    stepSkip.textContent = t.skip;
    stepSkip.hidden = sample;
  }
  placeTitle();
}
stepNext.onclick = () => goStage(STAGE_ORDER[STAGE_ORDER.indexOf(stage) + 1]);
stepSkip.onclick = () => {
  if (stage === 'draw') {
    replaceDrawing(demoCloud(expert.warps, expert.rows), 'sample cloud');
    goStage('tech');
  } else if (stage === 'tech') {
    pushUndo(); // skipping is undoable
    assignments = emptyAssignments(assignments.defaultEdge);
    selection = null;
    rebuild(false);
    goStage('weave');
  }
};
/** The vertical title stands beside the cloth's right edge (① ②), or at the
 * right edge on the loom, below the expert panel's title bar. */
function placeTitle(): void {
  const dpr = window.devicePixelRatio || 1;
  let x: number, y: number;
  if (stage === 'weave') {
    x = window.innerWidth - 190;
    y = Math.round(window.innerHeight * 0.3);
  } else if (stage === 'tech' && canvas.clientWidth >= 760) {
    // ② at the head of the right column, above the question.
    x = canvas.clientWidth * (1 - GUIDE_COLUMN) + 36;
    y = 72;
  } else {
    const e = extent();
    x = ((e.width - cam.cx) * cam.scale + canvas.width / 2) / dpr + 26;
    y = (canvas.height / 2 - (e.height - cam.cy) * cam.scale) / dpr;
  }
  vtitle.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
const recede = new Recede({ near: 90, delay: 20_000, hold: () => stage === 'tech', quiet: () => finished, onChange: () => syncInert() });
recede.add(() => document.getElementById('left'));
recede.add(() => document.querySelector<HTMLElement>('.lil-gui.root'));
recede.add(() => document.getElementById('stats'));
/** What cannot be seen cannot be focused: the idle screen when not idle, the
 * interface while idle, and panels that have receded. */
function syncInert(): void {
  const ui = ['left', 'stages', 'stepnav', 'stats', 'source', 'viewbar', 'guide', 'guide-lines'].map((id) => document.getElementById(id));
  ui.push(document.querySelector<HTMLElement>('.lil-gui.root'));
  for (const el of ui) if (el) el.inert = idle || el.classList.contains('receded');
  document.getElementById('idle')!.inert = !idle;
  document.getElementById('finish')!.inert = !finished || idle;
}
function setStage(s: Stage): void {
  stage = s;
  document.body.dataset.stage = s;
  stageBtns.forEach((b) => b.classList.toggle('on', b.dataset.stage === s));
  drawPanel.el.hidden = s !== 'draw';
  guide.el.hidden = s !== 'tech';
  if (s === 'tech') techUndoFloor = undoStack.length;
  if (s !== 'tech') guideOverlay.hide();
  weavePanel.hidden = s !== 'weave';
  if (s !== 'weave') annos.clear();
  if (s !== 'weave') {
    endDirected();
    closeFinish();
    toggles.flipped = false;
    flipYaw = null;
    flipAfterMove = false;
    weaving.playing = false;
    applyProgress(true); // finished cloth outside the weave stage
  } else {
    ensureSchedule();
    ensureTails();
    ensureLoom();
    if (!idle) loomUi.view = 'loom'; // ③ opens on the loom, weaving
    loomUi.m = loomUi.view === 'loom' ? 0 : 1;
    loomMove = null;
    applyProgress(true); // the schedule may have changed while away
    Object.assign(orbit, fitOrbitNow());
    updateWeaveUi(true);
    // ③ never opens on the finished cloth: it starts weaving at once (idle starts its own loop).
    if (!idle && !exporting) startDirected();
  }
  hover = null;
  uploadHilite();
  updateGrid();
  syncWeave();
  updateCursor();
  Object.assign(cam, fit());
  syncSteps();
  left.scrollTop = 0; // the panel is shared: a new stage's opens at its top
  recede.reveal(); // show the panels on arrival, then let them recede
  dirty = true;
}
/** The one line of guidance at the top centre; fades in when it changes. */
let hintText = '';
const TOUCH_ONLY = !window.matchMedia('(any-hover: hover)').matches; // no keys or mouse to mention
function setHint(t: string): void {
  if (t === hintText) return;
  hintText = t;
  toolHint.classList.remove('in');
  void toolHint.offsetWidth; // restart the fade
  toolHint.textContent = t;
  toolHint.classList.add('in');
}
function updateCursor(): void {
  canvas.dataset.cursor = stage === 'draw' ? (draw.tool === 'brush' ? 'paint' : draw.tool) : stage === 'tech' ? 'pick' : 'grab';
  const h = TOOLS.find((t) => t.id === draw.tool)!;
  setHint((TOUCH_ONLY && h.touchHint) || h.hint);
  updateBrushCursor();
  updateFillPreview();
}

// ---- Brush cursor and fill preview (draw stage) ----
function updateBrushCursor(): void {
  const show = stage === 'draw' && !space && lastPointer?.inside && draw.tool === 'brush';
  brushCursor.style.display = show ? 'block' : 'none';
  if (!show || !lastPointer) return;
  const dpr = window.devicePixelRatio || 1;
  const d = Math.max(4, (draw.brush * cam.scale) / dpr);
  const ci = draw.color;
  const p = drawing.palette;
  brushCursor.style.width = brushCursor.style.height = `${d}px`;
  brushCursor.style.left = `${lastPointer.x}px`;
  brushCursor.style.top = `${lastPointer.y}px`;
  brushCursor.style.color = `rgb(${p[ci * 3]},${p[ci * 3 + 1]},${p[ci * 3 + 2]})`;
}
function updateFillPreview(c: { w: number; r: number } | null = lastPointer?.inside ? hoverCell : null): void {
  const want = stage === 'draw' && !space && draw.tool === 'fill' && !!c;
  const idx = want && c ? c.r * drawing.warps + c.w : -1;
  if (!want) {
    if (fillHover !== -1) {
      fillHover = -1;
      view.fillPreview = -1;
      uploadHilite();
    }
    return;
  }
  fillHover = idx;
  const { mask } = floodMask(drawing, c!.w, c!.r, draw.color);
  for (let i = 0; i < mask.length; i++) mask[i] *= 64;
  view.fillPreview = draw.color;
  renderer.uploadHilite(mask, drawing.warps, drawing.rows);
  dirty = true;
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
  replaceDrawing(d, `${name}  ${img.width}×${img.height} → ${d.palette.length / 3} colours`);
}
if (!KIOSK) attachImageDrop(document.getElementById('drop')!, useImage, toast);

// ---- Pointer ----
let stroke: { snap: Snap; x: number; y: number } | null = null;
let down: { x: number; y: number } | null = null;

attachCameraControls(canvas, cam, fit, () => (dirty = true), (e) => stage !== 'draw' || space || e.button !== 0, () => stage !== 'weave');
attachOrbitControls(canvas, orbit, surface, fitOrbitNow, () => stage === 'weave', () => {
  dirty = true;
  cancelLoomMove(); // a hand on the camera ends a move
}, (px, py) => (loomUi.m < 1 ? loomPick(px, py) : undefined) as V3 | null, setYaw);

function applyTool(x: number, y: number): void {
  paintBrush(drawing, x, y, draw.brush, draw.color);
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || space) return;
  if (stage === 'tech') {
    down = { x: e.offsetX, y: e.offsetY };
    return;
  }
  if (stage !== 'draw') return;
  const [px, py] = cellPos(e);
  if (draw.tool === 'brush' && stampTouches(px, py)) {
    canvas.setPointerCapture(e.pointerId);
    stroke = { snap: snap(), x: px, y: py };
    applyTool(px, py);
    uploadDraftCells();
    return;
  }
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
      updateFillPreview(c);
    }
    return;
  }
});
// The brush circle follows zoom (this runs after the camera's own wheel handler).
canvas.addEventListener('wheel', () => updateBrushCursor());
canvas.addEventListener('dblclick', () => updateBrushCursor()); // after the camera's fit
// Brush size: ⌥ / Alt + wheel (capture, before the zoom handler).
canvas.addEventListener(
  'wheel',
  (e) => {
    if (stage !== 'draw' || !e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // Trackpads send many small events: one step per ~40 px of scroll.
    const d = e.deltaMode === 1 ? (e.deltaY || e.deltaX) * 40 : e.deltaY || e.deltaX;
    altWheel += d;
    while (Math.abs(altWheel) >= 40) {
      const n = Math.sign(altWheel);
      altWheel -= n * 40;
      drawPanel.nudgeBrush(-n);
    }
  },
  { capture: true, passive: false },
);
canvas.addEventListener('pointermove', (e) => {
  const c = cellAt(e);
  if (stage === 'draw') {
    lastPointer = { x: e.clientX, y: e.clientY, inside: !!c || !!stroke };
    hoverCell = c ? { w: c.w, r: c.r } : null;
    updateBrushCursor();
    const idx = c ? c.r * drawing.warps + c.w : -1;
    if (draw.tool === 'fill' && idx !== fillHover && !stroke) updateFillPreview(c);
  }
  if (stroke) {
    // Every sample the browser coalesced into this event, joined by
    // overlapping stamps, so fast strokes never break.
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = cellPos(ev);
      paintStroke(drawing, stroke.x, stroke.y, x, y, draw.brush, draw.color, stampTouches);
      stroke.x = x;
      stroke.y = y;
    }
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
      // Clicking a place on the cloth asks about it; the guide always keeps one highlighted.
      const s = pick(e);
      if (s) selection = s;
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
  if (lastPointer) lastPointer.inside = false;
  updateBrushCursor();
  if (!stroke) updateFillPreview(null);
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
    updateBrushCursor();
    updateFillPreview(null);
    e.preventDefault();
    return;
  }
  if (idle) {
    if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) exitIdle(); // a focused 开始 clicks itself
    return;
  }
  if (e.key === 'Escape' && finished) {
    closeFinish();
    return;
  }
  if (e.key === '1') goStage('draw');
  if (e.key === '2') goStage('tech');
  if (e.key === '3') goStage('weave');
  if (stage === 'draw') {
    const k = e.key.toLowerCase();
    if (k === 'b') drawPanel.setTool('brush');
    if (k === 'g') drawPanel.setTool('fill');
    if (k === 'i') {
      drawPanel.showMore(); // its button lives under 更多
      drawPanel.setTool('eyedropper');
    }
    if (e.key === '[' || e.key === ']') {
      // Bigger brushes step faster.
      const step = draw.brush >= 20 ? 4 : draw.brush >= 10 ? 2 : 1;
      drawPanel.nudgeBrush(e.key === ']' ? step : -step);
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
const gui = new GUI({ title: 'Expert' });
gui.close();
if (KIOSK) gui.hide();
const redraw = () => (dirty = true);
let timer = 0;
const later = () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => rebuild(false), 120);
};
const fEdge = gui.addFolder('Slits & joins');
fEdge.add(expert, 'slitMinRun', 1, 3, 1).name('Count slits ≥ rows').onChange(later);
fEdge.add(silk, 'slitWidth', 0, 0.6, 0.01).name('Slit width').onChange(redraw);
const reJoin = () => {
  // New join parameters apply to the global switch and every join override.
  if (assignments.defaultEdge.kind === 'join') assignments.defaultEdge = joinEdge();
  for (const [k, v] of assignments.edges) if (v.kind === 'join') assignments.edges.set(k, joinEdge());
  later();
};
fEdge.add(expert, 'joinInterval', 2, 24, 1).name('搭梭 dasuo interval (rows)').onChange(reJoin);
fEdge.add(expert, 'joinMinLength', 0, 80, 1).name('Join only slits ≥ rows (0 = all)').onChange(reJoin);
const fTech = gui.addFolder('Techniques');
// Default for newly applied outlines; each boundary's own width is under ② 细调.
fTech.add(expert, 'outlineWidth', { '1': 1, '2': 2 }).name('勾 gōu default width');
fTech.add(expert, 'guanStep', 1, 8, 0.5).name('掼 guàn shade width (warps)').onChange(() => {
  for (const [k, t] of assignments.regions) if (t.kind === 'guan') assignments.regions.set(k, { ...t, stepWidth: expert.guanStep });
  later();
});
const fCanvas = gui.addFolder('Canvas');
fCanvas.add(expert, 'warps', 40, MAX_WARPS, 1).name('Warps (new / import)');
fCanvas.add(expert, 'rows', 20, MAX_ROWS, 1).name('Rows (new)');
fCanvas.add(expert, 'imageColours', 2, MAX_PALETTE_SIZE, 1).name('Import colours');
fCanvas.add(expert, 'seed', 1, 99, 1).name('K-means seed');
const fView = gui.addFolder('View');
fView.add(view, 'showGrid').name('Grid').onChange(redraw);
fView.add(view, 'sourceMix', 0, 1, 0.01).name('Drawing overlay').onChange(redraw);
fView.add({ reset: () => { Object.assign(cam, fit()); Object.assign(orbit, fitOrbitNow()); dirty = true; } }, 'reset').name('Fit view');
fView.add(shape, 'bend', 0, 1, 0.01).name('Bend').onChange(redraw);
fView.add(shape, 'wave', 0, 1, 0.01).name('Ripple').onChange(redraw);
const fTails = gui.addFolder('Tails');
fTails.add(tailOpts, 'show').name('Show tails').onChange(redraw);
fTails.add(tailOpts, 'cap', 0, 60000, 500).name('LOD cap').onFinishChange(() => {
  applyTailCap();
  if (build) renderStats(build, expert.slitMinRun, tailInfo());
  redraw();
});
const fSched = gui.addFolder('Scheduling');
const reSched = () => { schedule = null; if (stage === 'weave') { ensureSchedule(); applyProgress(true); } };
fSched.add(expert, 'riseMax', 1, 30, 1).name('Rise max (rows)').onChange(reSched);
fSched.add(expert, 'pocketMinW', 0, 12, 1).name('Pocket narrower than warps').onChange(reSched);
fSched.add(expert, 'pocketMaxD', 1, 30, 1).name('Pocket deeper than rows').onChange(reSched);
fSched.add(expert, 'sameColour').name('Same colour first').onChange(reSched);
const fLight = gui.addFolder('Light');
fLight.add(silk, 'mode', { Silk: 'silk', 'Plain colour': 'flat' }).name('Render').onChange(redraw);
fLight.add(silk, 'lightAzimuth', 0, 360, 1).name('Azimuth').onChange(redraw).listen();
fLight.add(silk, 'lightElevation', 5, 90, 1).name('Elevation').onChange(redraw);
fLight.add(anim, 'rotateSpeed', 1, 90, 1).name('Light turning °/s');
fLight.add(silk, 'lightIntensity', 0, 3, 0.01).name('Intensity').onChange(redraw);
fLight.add(silk, 'ambient', 0, 1, 0.01).name('Ambient').onChange(redraw);
fLight.add(silk, 'sheen', 0, 3, 0.01).name('Sheen').onChange(redraw);
fLight.add(silk, 'sheenShift', 0, 1, 0.01).name('Sheen shift').onChange(redraw);
fLight.add(silk, 'exposure', 0.2, 3, 0.01).name('Exposure').onChange(redraw);
fLight.add(silk, 'backIntensity', 0.2, 6, 0.01).name('Back light').onChange(redraw);
const fThread = gui.addFolder('Thread');
fThread.add(silk, 'picksPerRow', 2, 8, 2).name('Fine wefts/row (look only)').onChange(redraw);
fThread.add(silk, 'fibers', 3, 24, 1).name('Filaments').onChange(redraw);
fThread.add(silk, 'relief', 0.1, 2, 0.01).name('Relief').onChange(redraw);
fThread.add(silk, 'weftFill', 0.7, 1, 0.01).name('Weft fill').onChange(redraw);
fThread.add(silk, 'twist', 0, 30, 0.5).name('Twist °').onChange(redraw);
fThread.add(silk, 'dyeJitter', 0, 0.4, 0.005).name('Dye jitter').onChange(redraw);
// Diagnostic for P0-01 (VIDEO-ANALYSIS): a contrasting warp shows the over/under crossings.
const warpHex = { warp: '#' + silk.warpColor.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('') };
fThread.addColor(warpHex, 'warp').name('Warp colour').onChange((v: string) => {
  silk.warpColor = [1, 3, 5].map((k) => parseInt(v.slice(k, k + 2), 16) / 255) as [number, number, number];
  redraw();
});
for (const f of [fEdge, fTech, fCanvas, fView, fTails, fSched, fLight, fThread]) f.close();

// ---- Boot ----
/** The page has no size at the moment (its frame is not laid out yet): measure again every frame until it has. */
let unsized = false;
function resize(): void {
  queueMicrotask(() => updateBrushCursor()); // the brush circle follows the new scale
  if (exporting) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  unsized = w === 0 || h === 0;
  if (unsized) return; // a canvas of 0 would stop the frame loop (the magnifier cannot copy it)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    Object.assign(cam, fit());
    if (stage === 'weave') Object.assign(orbit, fitOrbitNow());
    dirty = true;
  }
  placeTitle();
}
window.addEventListener('resize', resize);
resize();
setSourceName('sample cloud');
rebuild(true);
// ---- Idle (待机): the first screen, and where the piece returns when nobody
// is at it (exhibition). The loom weaves the sample cloud on its own, in a
// loop; 开始 / Enter begins at ①. Away = 90 s with no input (pointer, wheel,
// keys); for the last 10 s the scene dims and asks 还在吗？, and any input
// cancels. Weaving in progress, an export, or an open file dialog count as
// someone being there. ?idle=0 opens straight at ①.
const IDLE_AFTER_MS = 90_000;
const KIOSK_REFRESH_MS = 4 * 3600_000;
const IDLE_WARN_MS = 10_000; // the 还在吗？ warning before idle
const IDLE_HOLD_MS = 1_500; // the finished cloth rests on the loom before it is taken off
// The first screen opens on what the visitor will end up with: the finished
// cloth off the loom, then held to the light; then the loom weaves it, and
// the cloth comes off again (a loop).
const IDLE_FRONT_MS = 2_500;
const IDLE_BACK_LIGHT = 5; // a stronger lamp than ③'s: seen from across a room (visual choice)
const IDLE_CLOTH_MS = 9_000; // front, then backlit, before the loom
const IDLE_SWAY = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.22; // radians, a slow turn so the slits and the silk catch the light
// Defaults to hand the next visitor (taken before anyone has touched anything).
const EXPERT_DEFAULTS = { ...expert };
const SILK_DEFAULTS = { ...silk };
const VIEW_DEFAULTS = { ...view };
const ANIM_DEFAULTS = { ...anim };
const TAIL_DEFAULTS = { ...tailOpts };
let idleHold = 0;
let idleCloth = 0; // when the finished cloth came up (0 = on the loom)
let idleSwap = 0; // the fade from the cloth to the loom
let idleFade = 0;
let warned = false;
let lastInput = performance.now();
const touch = () => (lastInput = performance.now());
for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const) window.addEventListener(t, touch, { passive: true, capture: true });
document.querySelector<HTMLButtonElement>('#idle .begin')!.onclick = () => exitIdle();
if (KIOSK) {
  // Two ways in: draw, or straight to ② with the sample (about 90 seconds in all).
  document.querySelector('#idle .begin .en')!.textContent = 'Draw your own';
  const use = document.querySelector<HTMLButtonElement>('#idle .use')!;
  use.hidden = false;
  use.onclick = () => exitIdle('tech');
  document.querySelector<HTMLElement>('#finish [data-f=video]')!.hidden = false;
  document.querySelector<HTMLElement>('#finish [data-f=share]')!.hidden = true; // the visitor's own apps are not on this machine
}
/** Everything the last visitor changed goes back to its default. */
function resetVisitor(): void {
  stroke = null; // a stroke in progress is dropped (the drawing is replaced below)
  down = null;
  selection = null;
  hover = null;
  Object.assign(expert, EXPERT_DEFAULTS);
  Object.assign(silk, SILK_DEFAULTS); // light direction, backlight, thread look
  Object.assign(view, VIEW_DEFAULTS); // slits off
  Object.assign(anim, ANIM_DEFAULTS); // auto-rotate off
  Object.assign(tailOpts, TAIL_DEFAULTS);
  toggles.backlit = false;
  toggles.flipped = false;
  weaving.mode = 'regions';
  speedEl.value = speedEl.defaultValue;
  weaving.stepsPerSec = speedOf(+speedEl.value);
  draw.brush = BRUSH_DEFAULT;
  draw.color = 1;
  drawPanel.setTool('brush');
  cancelLoomMove();
  loomUi.view = 'loom';
  loomUi.m = 0;
  loomUi.follow = false;
  replaceDrawing(demoCloud(expert.warps, expert.rows), 'sample cloud'); // default techniques too
  undoStack.length = 0;
  redoStack.length = 0;
  drawPanel.setHistory(false, false);
  drawPanel.sync();
  (document.activeElement as HTMLElement | null)?.blur?.();
  document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
  gui.close();
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}
/** Go to idle; `fade` dims out first (500 ms), as for every change of scene. */
function enterIdle(fade = false): void {
  if (idle || idleFade) return;
  const go = () => {
    idleFade = 0;
    setWarn(false);
    closeFinish(false); // before the camera is fitted for idle
    resetVisitor();
    idle = true;
    document.body.classList.add('idle');
    // The scripted tour opens on the loom at work (its storyboard).
    if (!TOUR) loomUi.view = 'off';
    setStage('weave'); // fits the camera for idle (loomOrbit / offFit read `idle`)
    idleHold = 0;
    if (TOUR) startDirected(); // the same paced weave a visitor sees in ③
    else showIdleCloth();
    syncInert();
    document.body.classList.remove('fading');
  };
  if (!fade) return go();
  document.body.classList.add('fading');
  idleFade = window.setTimeout(go, FADE_MS);
}
/** The finished cloth on the first screen, front first. */
function showIdleCloth(): void {
  weaving.k = null;
  weaving.playing = false;
  applyProgress(true);
  // A stand runs for days: start afresh now and then, while nobody is there.
  if (KIOSK && performance.now() > KIOSK_REFRESH_MS) return refresh();
  idleCloth = performance.now();
  setIdleCaption('The finished cloth');
}
const idleCaption = document.querySelector<HTMLElement>('#idle .caption')!;
function setIdleCaption(t: string): void {
  if (t) idleCaption.textContent = t;
  idleCaption.classList.toggle('on', !!t);
}
/** From the cloth to the loom: fade out, swap, fade in; the weave starts from the first pass. */
function idleToLoom(): void {
  setIdleCaption('');
  document.body.classList.add('fading');
  idleSwap = window.setTimeout(() => {
    idleSwap = 0;
    endIdleCloth();
    Object.assign(orbit, fitOrbitNow());
    startDirected();
    syncWeave();
    document.body.classList.remove('fading');
  }, FADE_MS);
}
/** Put the light and the loom back as ③ expects them. */
function endIdleCloth(): void {
  idleCloth = 0;
  toggles.backlit = false;
  silk.backlight = 0;
  silk.backIntensity = SILK_DEFAULTS.backIntensity;
  loomMove = null;
  loomUi.view = 'loom';
  loomUi.m = 0;
}
function exitIdle(to: 'draw' | 'tech' = 'draw'): void {
  if (!idle) return;
  idle = false;
  clearTimeout(idleSwap);
  idleSwap = 0;
  setIdleCaption('');
  // Fade the loom out with the title, so ③'s panels never show on the way to ①.
  document.body.classList.add('fading');
  document.body.classList.remove('idle');
  weaving.playing = false;
  touch();
  goStage(to, () => {
    endDirected();
    endIdleCloth();
    weaving.k = null; // null = the finished cloth: the idle loop's half-woven state is not carried into ③
    applyProgress(true);
  });
  syncInert();
}
/** The 还在吗？ warning: the scene dims; any input brings it back. */
function setWarn(on: boolean): void {
  if (on === warned) return;
  warned = on;
  document.body.classList.toggle('still-here', on);
}
/** Per frame: keep the idle loop going, or fall back to idle when nobody is there. */
function idleTick(now: number): void {
  if (idle) {
    if (stage !== 'weave' || weaving.playing || idleSwap || loomMove) return;
    if (idleCloth) {
      const t = now - idleCloth;
      if (t > IDLE_CLOTH_MS) return idleToLoom();
      Object.assign(orbit, offFit()); // every frame: the words above may still change height (fonts loading)
      setYaw(IDLE_SWAY * Math.sin((2 * Math.PI * Math.max(0, t)) / IDLE_CLOTH_MS));
      dirty = true;
      if (t > IDLE_FRONT_MS && !toggles.backlit) {
        toggles.backlit = true;
        silk.backIntensity = IDLE_BACK_LIGHT;
        setIdleCaption('Held to the light, the slits between the colours shine');
      }
      return;
    }
    if (loomUi.view === 'off') return showIdleCloth(); // just taken off the loom
    if (!idleHold) idleHold = now + IDLE_HOLD_MS;
    else if (now > idleHold) {
      idleHold = 0;
      if (TOUR) {
        Object.assign(orbit, fitOrbitNow()); // the camera back where the loop began
        startDirected();
      } else setLoomView('off'); // woven: off the loom, and to the light
    }
    return;
  }
  if (TOUR) return; // the tour plays to its end and stays there: no "Still there?", no idle
  // On a stand only the paced weave counts (it ends by itself): at the slowest speed a left-behind weave would run for hours.
  const present = exporting || fileDialogOpen || (stage === 'weave' && weaving.playing && (director.on || !KIOSK));
  if (present) lastInput = now;
  if (stageFade || idleFade) return;
  const away = now - lastInput;
  if (away > IDLE_AFTER_MS) enterIdle(true);
  else setWarn(away > IDLE_AFTER_MS - IDLE_WARN_MS);
}
if (import.meta.env.DEV) {
  // Debug: age(ms) pretends nobody has touched anything for that long.
  (window as unknown as { kesiIdle: unknown }).kesiIdle = { enterIdle, exitIdle, age: (ms: number) => (lastInput = performance.now() - ms), isIdle: () => idle };
}

setStage('draw');
syncInert();
if (TOUR || KIOSK || new URLSearchParams(location.search).get('idle') !== '0') enterIdle(); // the tour always starts on the first screen
else document.body.classList.remove('idle'); // index.html starts idle, so no panel flashes up on loading

// ---- ?tour=1: the scripted tour for a screen recording (tour/tour.ts) ----
/** While the tour holds it, the end of the weave does not open the finished screen. */
let tourHold = false;
if (TOUR) {
  const script = () => (TOUR_LONG ? import('./tour/long').then((m) => m.runLongTour) : import('./tour/tour').then((m) => m.runTour));
  const start = () => void script().then((run) => run({
    cellToCss,
    drawing: () => ({ warps: drawing.warps, rows: drawing.rows, cells: drawing.cells, palette: drawing.palette }),
    holdFinish: (on) => (tourHold = on),
    showFinish: () => {
      // The finished screen in its usual light (the tour held the cloth to the light just before).
      toggles.backlit = false;
      syncWeave();
      showFinish();
    },
    showCloth: () => {
      endDirected();
      weaving.k = null;
      weaving.playing = false;
      loomMove = null;
      loomUi.view = 'off';
      loomUi.m = 1;
      applyProgress(true);
      Object.assign(orbit, fitOrbitNow());
      syncWeave();
      syncSteps();
      dirty = true;
    },
    closeUp: (w, r, rows) => {
      const o = fitOrbit(surface(), canvas.width, canvas.height, 0, 0, 0, 0);
      const k = rows / drawing.rows;
      Object.assign(orbit, o, { dist: o.dist * k, tx: o.tx + w - drawing.warps / 2, ty: o.ty + (r - drawing.rows / 2) * drawing.cellAspect });
      toggles.backlit = true;
      silk.backlight = 1;
      syncWeave();
      dirty = true;
    },
    reweave: (key) => {
      if (!selection) return;
      applyChoice(assignments, regions, drawing.palette, selection, key, choiceParams());
      rebuild(false);
      applyProgress(true);
    },
    cut: (to) => {
      toggles.backlit = false;
      silk.backlight = 0;
      setStage(to);
    },
    rewind: () => enterIdle(true),
    woven: () => !weaving.playing,
    clothKey: () => {
      let h = 0x811c9dc5;
      const add = (x: number) => (h = Math.imul(h ^ x, 0x01000193));
      if (build) for (const a of [build.state.color, build.slit, build.join]) for (let i = 0; i < a.length; i++) add(a[i]);
      return h >>> 0;
    },
    swing: (yaw, ms) => new Promise<void>((done) => {
      // Starts once a move on or off the loom has ended (the move sets the camera every frame).
      let y0 = 0, t0 = 0;
      const wait = () => {
        if (loomMove) return void requestAnimationFrame(wait);
        y0 = orbit.yaw;
        t0 = performance.now();
        requestAnimationFrame(step);
      };
      const step = () => {
        const f = Math.min(1, (performance.now() - t0) / ms);
        setYaw(y0 + yaw * (f * f * (3 - 2 * f)));
        dirty = true;
        if (f < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(wait);
    }),
  })).catch((err) => {
    // A step that failed must not leave the page deaf to real input.
    console.error('tour stopped:', err);
    releaseTour();
    tourHold = false;
  });
  // Fonts and the first frames first, so the recording starts on a settled screen.
  void document.fonts.ready.then(() => setTimeout(start, 900));
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  idleTick(now);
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
    setYaw(Math.abs(d) <= step ? flipYaw : orbit.yaw + Math.sign(d) * step);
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
  if (loomMove && stage === 'weave') {
    loomMove.t = Math.min(1, loomMove.t + dt / (loomMove.dur ?? 1.6));
    const e = loomMove.t * loomMove.t * (3 - 2 * loomMove.t);
    const wasOn = onLoom();
    loomUi.m = loomMove.m0 + (loomMove.m1 - loomMove.m0) * e;
    Object.assign(orbit, lerpOrbit(loomMove.from, loomMove.to, e));
    if (wasOn !== onLoom()) applyProgress(true); // laid weft shows off the loom, not on it
    if (loomMove.t >= 1) {
      loomMove = null;
      if (flipAfterMove) {
        flipAfterMove = false;
        toggles.flipped = true;
        flipYaw = orbit.yaw + Math.PI;
        syncWeave();
      }
    }
    dirty = true;
  }
  if (loomUi.follow && loomFocus && !loomMove && onLoom()) {
    // 跟随梭子: the camera target eases to the passing shuttle.
    const r = Math.min(1, 4 * dt);
    orbit.tx += (loomFocus[0] - orbit.tx) * r;
    orbit.ty += (loomFocus[1] - orbit.ty) * r;
    orbit.tz += (loomFocus[2] - orbit.tz) * r;
    if (loomD) orbit.dist += (0.55 * loomD.W - orbit.dist) * r;
    dirty = true;
  }
  if (stage === 'weave' && loomUi.m === 0 && !loomMove && Math.abs(orbit.yaw) > LOOM_YAW_MAX) {
    // On the loom the back is not drawn (no tails there): stay in front; 下机 to see the back.
    orbit.yaw = Math.sign(orbit.yaw) * LOOM_YAW_MAX;
    dirty = true;
  }
  if (weaving.playing && stage === 'weave' && schedule) {
    // Directed: the pace of the step being woven (slow start, key moments, rush to the end).
    if (director.on && director.pacing) weaving.stepsPerSec = director.rush || rateAt(director.pacing, weaving.k ?? 0);
    weaving.k = (weaving.k ?? 0) + weaving.stepsPerSec * dt;
    if (weaving.k >= schedule.stepCount) {
      weaving.k = null;
      weaving.playing = false;
      const wasDirected = director.on;
      endDirected();
      if ((wasDirected || KIOSK) && !idle && !tourHold) showFinish();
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
    if (!KIOSK || now - exportMoved < EXPORT_STUCK_MS) beat(); // no beat: the watchdog restarts the stand
    requestAnimationFrame(frame);
    return;
  }
  if (unsized) resize();
  if (dirty && !unsized) {
    if (stage === 'weave') {
      const lf = loomUi.m < 1 ? loomFrameNow() : null;
      renderer.render(cam, view, silk, { orbit, surface: surface(), stepK: currentStepK(), showTails: tailOpts.show, loom: loomViewFor(orbit, silk, lf) });
    }
    else {
      renderer.render(cam, view, { ...silk, mode: 'draft' }, undefined, [0.922, 0.91, 0.882]); // --wall
      placeTitle(); // the camera may have moved
      // Same task as the render: the magnifier copies the frame just drawn.
      if (stage === 'tech' && canvas.clientWidth >= 760) guideOverlay.frame(overlayFrame(), canvas);
      else guideOverlay.hide();
    }
    dirty = stage === 'weave' && weaving.playing && loomUi.m < 1; // shuttles move every frame
  }
  beat();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

