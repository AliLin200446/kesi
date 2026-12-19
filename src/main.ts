import GUI from 'lil-gui';
import { Renderer, type ViewOptions } from './render/renderer';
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
} from './weave/craft-constants';
import { renderHover, renderPalette, renderStats } from './ui/hud';

const canvas = document.getElementById('fabric') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

const source = makeTestPattern();
renderer.uploadSource(source);

const loom: LoomParams = {
  warps: DEFAULT_WARPS,
  rowRatio: ROW_RATIO_DEFAULT,
  paletteSize: PALETTE_SIZE_DEFAULT,
  slitMinRun: SLIT_MIN_RUN_DEFAULT,
  seed: 1,
};
const view: ViewOptions = { showGrid: true, showSlits: false, sourceMix: 0, hoverRow: -1 };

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

function rebuild(refit: boolean): void {
  build = buildWeave(source, loom);
  renderer.uploadState(build.state, packStateTexture(build.state));
  renderStats(build);
  renderPalette(build);
  if (refit) Object.assign(cam, fit());
  dirty = true;
  // Exposed for inspection from the console / automated checks.
  (window as unknown as { kesi: unknown }).kesi = { build, cam, loom, view };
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
  const warp = Math.floor(x);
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
const fView = gui.addFolder('View 视图');
fView.add(view, 'showGrid').name('网格 grid').onChange(() => (dirty = true));
fView.add(view, 'showSlits').name('标缝 mark slits').onChange(() => (dirty = true));
fView.add(view, 'sourceMix', 0, 1, 0.01).name('画稿 drawing').onChange(() => (dirty = true));
fView.add({ reset: () => { setCam(fit()); dirty = true; } }, 'reset').name('复位 fit view');

function frame(): void {
  if (dirty) {
    renderer.render(cam, view);
    dirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
