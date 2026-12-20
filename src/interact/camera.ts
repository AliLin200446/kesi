/**
 * 2D camera over the cloth. Units: one warp pitch = 1. y up, origin at the
 * bottom-left of the cloth. `scale` is device pixels per warp pitch.
 */
export interface Camera {
  cx: number;
  cy: number;
  scale: number;
}

export interface Extent {
  width: number; // warps
  height: number; // rows × cellAspect
}

export const MAX_SCALE = 600; // device px per warp: single-thread level

/** Screen insets (device px) kept clear of the cloth when fitting, e.g. for HUD and panel. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function fitCamera(ext: Extent, vw: number, vh: number, inset: Insets = { left: 0, right: 0, top: 0, bottom: 0 }): Camera {
  const aw = Math.max(1, vw - inset.left - inset.right);
  const ah = Math.max(1, vh - inset.top - inset.bottom);
  const scale = Math.min(aw / ext.width, ah / ext.height);
  // Centre the cloth in the free area, not the whole screen.
  const offX = (inset.left - inset.right) / 2;
  const offY = (inset.bottom - inset.top) / 2;
  return { cx: ext.width / 2 - offX / scale, cy: ext.height / 2 - offY / scale, scale };
}

/** Convert a device-pixel position (y down, from the canvas top-left) to cloth units. */
export function screenToCloth(cam: Camera, px: number, py: number, vw: number, vh: number): [number, number] {
  return [(px - vw / 2) / cam.scale + cam.cx, (vh - py - vh / 2) / cam.scale + cam.cy];
}

/**
 * Wheel/drag/pinch controls. Calls `onChange` whenever the camera moves.
 * `getFit` returns the fit-to-screen camera (used for limits and reset).
 */
export function attachCameraControls(
  canvas: HTMLCanvasElement,
  cam: Camera,
  getFit: () => Camera,
  onChange: () => void,
  /** Whether a one-pointer drag starting with this event pans (else the tool gets it). */
  canPan: (e: PointerEvent) => boolean = () => true,
  /** Off while another control owns the canvas (the 3D orbit in the weave stage). */
  enabled: () => boolean = () => true,
): void {
  const dpr = () => window.devicePixelRatio || 1;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;

  const zoomAt = (px: number, py: number, factor: number) => {
    const vw = canvas.width;
    const vh = canvas.height;
    const [wx, wy] = screenToCloth(cam, px, py, vw, vh);
    const minScale = getFit().scale * 0.4;
    cam.scale = Math.min(MAX_SCALE, Math.max(minScale, cam.scale * factor));
    // Keep the cloth point under the cursor fixed.
    cam.cx = wx - (px - vw / 2) / cam.scale;
    cam.cy = wy - (vh - py - vh / 2) / cam.scale;
    onChange();
  };

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!enabled()) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 0.05 : 0.0018;
      zoomAt(e.offsetX * dpr(), e.offsetY * dpr(), Math.exp(-e.deltaY * k));
    },
    { passive: false },
  );

  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled()) return;
    // A second finger always joins (pinch), even when the first one draws.
    if (pointers.size === 0 && !canPan(e)) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.offsetX, y: e.offsetY };
    if (pointers.size === 1) {
      cam.cx -= ((cur.x - prev.x) * dpr()) / cam.scale;
      cam.cy += ((cur.y - prev.y) * dpr()) / cam.scale;
      onChange();
    }
    pointers.set(e.pointerId, cur);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) zoomAt(((a.x + b.x) / 2) * dpr(), ((a.y + b.y) / 2) * dpr(), d / pinchDist);
      pinchDist = d;
    }
  });
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinchDist = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', (e) => {
    if (!enabled() || !canPan(e as PointerEvent)) return;
    Object.assign(cam, getFit());
    onChange();
  });
}
