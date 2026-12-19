import GUI from 'lil-gui';
import { Renderer, type SilkParams, type ViewOptions } from './render/renderer';
import { attachCameraControls, fitCamera, screenToCloth, type Camera } from './interact/camera';
import { buildWeave, packStateTexture, type BuildResult, type LoomParams } from './weave/build';
import { makeTestPattern } from './weave/test-pattern';
import {
  DEFAULT_WARPS,
  MAX_WARPS,
  PALETTE_SIZE_DEFAULT,
  PALETTE_SIZE_RANGE,
  ROW_RATIO_DEFAULT,
  ROW_RATIO_RANGE,
  SLIT_MIN_RUN_DEFAULT,
  PICKS_PER_ROW_DEFAULT,
  WARP_COLOR_SRGB,
  SLIT_WIDTH_DEFAULT,
  JOIN_INTERVAL_DEFAULT,
  MAX_SLIT_LENGTH_DEFAULT,
} from './weave/craft-constants';
import { renderHover, renderPalette, renderStats, setSourceName, toast } from './ui/hud';
import { attachImageDrop, loadFile, pickImage } from './interact/image-input';
import { OUTLINE_DEFAULTS, QIANG_DEFAULTS } from './weave/techniques';
import type { RGBAImage } from './weave/resample';

const canvas = document.getElementById('fabric') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

const testPattern = makeTestPattern();
let source: RGBAImage = testPattern;
renderer.uploadSource(source);
setSourceName('test pattern (procedural)');

const loom: LoomParams = {
  warps: DEFAULT_WARPS,
  rowRatio: ROW_RATIO_DEFAULT,
  paletteSize: PALETTE_SIZE_DEFAULT,
  slitMinRun: SLIT_MIN_RUN_DEFAULT,
  seed: 1,
  joinMode: 'off',
  joinInterval: JOIN_INTERVAL_DEFAULT,
  maxSlitLength: MAX_SLIT_LENGTH_DEFAULT,
  qiang: { ...QIANG_DEFAULTS },
  outline: { ...OUTLINE_DEFAULTS },
};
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
  flipTheta: 0,
};
// Targets that the animated values ease towards.
const toggles = { backlit: false, flipped: false };
const anim = { autoRotate: false, rotateSpeed: 12 };

let build: BuildResult | null = null;
const cam: Camera = { cx: 0, cy: 0, scale: 1 };
let dirty = true;

const extent = () =>
  build ? { width: build.state.warps, height: build.state.rows * build.state.cellAspect } : { width: 1, height: 1 };
const fit = () => {
  // Keep the cloth clear of the HUD (top-left) and the panel (top-right):
  // try the HUD beside the cloth and the HUD above it, keep the bigger one.
  const d = window.devicePixelRatio || 1;
  const narrow = canvas.clientWidth < 760;
  const layouts = narrow
    ? [{ left: 12, right: 12, top: 240, bottom: 100 }]
    : [
        { left: 330, right: 290, top: 40, bottom: 90 },
        { left: 24, right: 290, top: 250, bottom: 90 },
      ];
  let best = fitCamera(extent(), canvas.width, canvas.height);
  best.scale = 0;
  for (const l of layouts) {
    const c = fitCamera(extent(), canvas.width, canvas.height, {
      left: l.left * d, right: l.right * d, top: l.top * d, bottom: l.bottom * d,
    });
    if (c.scale > best.scale) best = c;
  }
  return best;
};

function rebuild(refit: boolean): boolean {
  try {
    build = buildWeave(source, loom);
  } catch (err) {
    // Keep the last good cloth on screen; say why this one failed.
    toast(`Weave failed: ${(err as Error).message}`);
    return false;
  }
  renderer.uploadState(build.state, packStateTexture(build.state));
  renderStats(build);
  renderPalette(build);
  if (refit) Object.assign(cam, fit());
  dirty = true;
  // Exposed for inspection from the console / automated checks.
  (window as unknown as { kesi: unknown }).kesi = { build, cam, loom, view, silk, anim, toggles, rebuild, renderer, useImage, loadBlob, markDirty: () => (dirty = true) };
  return true;
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    Object.assign(cam, fit());
    dirty = true;
  }
}

window.addEventListener('resize', resize);
resize();
rebuild(true);
attachCameraControls(canvas, cam, fit, () => (dirty = true));
const setCam = (c: Camera) => Object.assign(cam, c);

canvas.addEventListener('pointermove', (e) => {
  if (!build) return;
  const dpr = window.devicePixelRatio || 1;
  const [x, y] = screenToCloth(cam, e.offsetX * dpr, e.offsetY * dpr, canvas.width, canvas.height);
  const W = build.state.warps;
  const warp = toggles.flipped ? W - 1 - Math.floor(x) : Math.floor(x);
  const row = Math.floor(y / build.state.cellAspect);
  const inside = warp >= 0 && row >= 0 && warp < build.state.warps && row < build.state.rows;
  const hr = inside ? row : -1;
  if (hr !== view.hoverRow) {
    view.hoverRow = hr;
    dirty = true;
  }
  renderHover(build, warp, row);
});
canvas.addEventListener('pointerleave', () => {
  view.hoverRow = -1;
  renderHover(null, -1, -1);
  dirty = true;
});

// ---- Drawing input ----
function useImage(img: RGBAImage, name: string): void {
  const prev = source;
  source = img;
  if (!rebuild(true)) {
    source = prev; // keep drawing, name and cloth consistent
    return;
  }
  renderer.uploadSource(img);
  setSourceName(`${name}  ${img.width}×${img.height}`);
}
/** For scripted checks: load any Blob as the drawing. */
async function loadBlob(blob: Blob, name = 'blob'): Promise<void> {
  await loadFile(blob, useImage, toast, name);
}
attachImageDrop(document.getElementById('drop')!, useImage, toast);

// ---- Panel ----
const gui = new GUI({ title: 'KESI 缂丝' });
let timer = 0;
const later = (refit: boolean) => {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    rebuild(refit);
  }, 120);
};
const fLoom = gui.addFolder('Loom 织机');
fLoom.add(loom, 'warps', 40, MAX_WARPS, 1).name('经数 warps').onChange(() => later(true));
fLoom.add(loom, 'rowRatio', ROW_RATIO_RANGE[0], ROW_RATIO_RANGE[1], 0.01).name('纬粗比 row ratio').onChange(() => later(true));
fLoom.add(loom, 'paletteSize', PALETTE_SIZE_RANGE[0], PALETTE_SIZE_RANGE[1], 1).name('色数 colours').onChange(() => later(false));
fLoom.add(loom, 'seed', 1, 99, 1).name('k-means seed').onChange(() => later(false));
const fTech = gui.addFolder('Techniques 技法');
fTech.add(loom, 'slitMinRun', 1, 12, 1).name('缝 slit min run').onChange(() => later(false));
fTech.add(silk, 'slitWidth', 0, 0.6, 0.01).name('缝宽 slit width').onChange(() => (dirty = true));
fTech.add(loom, 'joinMode', { 关: 'off', 全部: 'all', 超长: 'threshold' }).name('搭梭 join').onChange(() => later(false));
fTech.add(loom, 'joinInterval', 2, 24, 1).name('搭梭间隔 interval').onChange(() => later(false));
fTech.add(loom, 'maxSlitLength', 2, 80, 1).name('缝长上限 max slit').onChange(() => later(false));
fTech.add(loom.qiang, 'mode', { 关: 'off', '长短戗 long': 'long', '长短戗 short': 'short' }).name('戗 qiang').onChange(() => later(false));
fTech.add(loom.qiang, 'bandWidth', 1, 16, 1).name('戗带宽 band (warps)').onChange(() => later(false));
fTech.add(loom.qiang, 'toothLength', 1, 8, 1).name('齿长 tooth (warps)').onChange(() => later(false));
fTech.add(loom.qiang, 'maxDeltaE', 2, 60, 1).name('戗色差上限 max ΔE').onChange(() => later(false));
fTech.add(loom.outline, 'enabled').name('勾 outline').onChange(() => later(false));
fTech.add(loom.outline, 'width', { '1': 1, '2': 2 }).name('勾宽 width').onChange(() => later(false));
fTech.add(loom.outline, 'minDeltaE', 5, 80, 1).name('勾阈值 min ΔE').onChange(() => later(false));
const fView = gui.addFolder('View 视图');
fView.add(view, 'showGrid').name('网格 grid').onChange(() => (dirty = true));
fView.add(view, 'showSlits').name('标缝 mark slits').onChange(() => (dirty = true));
fView.add(view, 'sourceMix', 0, 1, 0.01).name('画稿 drawing').onChange(() => (dirty = true));
const fDraft = gui.addFolder('Drawing 画稿');
fDraft.add({ open: () => pickImage(useImage, toast) }, 'open').name('打开图片 open image…');
fDraft.add({ test: () => useImage(testPattern, 'test pattern (procedural)') }, 'test').name('测试图 test pattern');
fView.add({ flip: () => { toggles.flipped = !toggles.flipped; dirty = true; } }, 'flip').name('翻面 flip');
fView.add({ reset: () => { setCam(fit()); dirty = true; } }, 'reset').name('复位 fit view');

const fLight = gui.addFolder('Light 光');
const redraw = () => (dirty = true);
fLight.add(silk, 'mode', ['silk', 'flat']).name('渲染 render').onChange(redraw);
fLight.add(silk, 'lightAzimuth', 0, 360, 1).name('方位 azimuth').onChange(redraw).listen();
fLight.add(silk, 'lightElevation', 5, 90, 1).name('高度 elevation').onChange(redraw);
fLight.add(anim, 'autoRotate').name('自转 auto rotate').onChange(redraw);
fLight.add(anim, 'rotateSpeed', 1, 90, 1).name('°/s');
fLight.add(silk, 'lightIntensity', 0, 3, 0.01).name('强度 intensity').onChange(redraw);
fLight.add(silk, 'ambient', 0, 1, 0.01).name('环境 ambient').onChange(redraw);
fLight.add(silk, 'sheen', 0, 3, 0.01).name('丝光 sheen').onChange(redraw);
fLight.add(silk, 'sheenShift', 0, 1, 0.01).name('瓣距 sheen shift').onChange(redraw);
fLight.add(silk, 'exposure', 0.2, 3, 0.01).name('曝光 exposure').onChange(redraw);
fLight.add(toggles, 'backlit').name('逆光 backlight').onChange(redraw);
fLight.add(silk, 'backIntensity', 0.2, 6, 0.01).name('背光强度 back light').onChange(redraw);
const fThread = gui.addFolder('Thread 丝线');
fThread.add(silk, 'picksPerRow', 1, 4, 1).name('每行纬数 picks/row').onChange(redraw);
fThread.add(silk, 'fibers', 3, 24, 1).name('丝数 filaments').onChange(redraw);
fThread.add(silk, 'relief', 0.1, 2, 0.01).name('起伏 relief').onChange(redraw);
fThread.add(silk, 'weftFill', 0.7, 1, 0.01).name('纬满 weft fill').onChange(redraw);
fThread.add(silk, 'twist', 0, 30, 0.5).name('捻角 twist °').onChange(redraw);
fThread.add(silk, 'dyeJitter', 0, 0.4, 0.005).name('染色不匀 dye jitter').onChange(redraw);
fThread.close();

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Ease toggled states: backlight fades, flip turns the cloth over.
  const ease = (cur: number, target: number, rate: number) => {
    const d = target - cur;
    return Math.abs(d) < 1e-3 ? target : cur + d * Math.min(1, rate * dt);
  };
  const bTarget = toggles.backlit ? 1 : 0;
  if (silk.backlight !== bTarget) {
    silk.backlight = ease(silk.backlight, bTarget, 5);
    dirty = true;
  }
  const fTarget = toggles.flipped ? Math.PI : 0;
  if (silk.flipTheta !== fTarget) {
    // Constant angular speed, ~0.9 s for a half turn.
    const step = (Math.PI / 0.9) * dt;
    const d = fTarget - silk.flipTheta;
    silk.flipTheta = Math.abs(d) <= step ? fTarget : silk.flipTheta + Math.sign(d) * step;
    dirty = true;
  }
  if (anim.autoRotate) {
    silk.lightAzimuth = (silk.lightAzimuth + anim.rotateSpeed * dt) % 360;
    dirty = true;
  }
  if (dirty) {
    renderer.render(cam, view, silk);
    dirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
