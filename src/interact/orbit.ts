/**
 * 3D orbit camera for the weave stage (SPEC §8.1: orbit, zoom from the whole
 * cloth down to one thread).
 *
 * World units are warp pitches. The cloth hangs in the x/y plane, centred on
 * the origin, face towards +z; y up. The surface may be bent (see
 * `clothSurface`, mirrored by cloth.vert).
 */

export interface Orbit {
  yaw: number; // radians, 0 = looking at the face from +z
  pitch: number; // radians
  dist: number; // camera to target
  tx: number;
  ty: number;
  tz: number;
  fov: number; // vertical, radians
}

export interface Surface {
  width: number; // warps
  height: number; // rows × cellAspect
  bend: number; // 0 flat .. 1 half a cylinder across the width
  wave: number; // 0 .. 1 gentle ripple
}

/** Point of the (possibly bent) cloth at uv ∈ [0,1]²; world units, centred. */
export function clothSurface(s: Surface, u: number, v: number): [number, number, number] {
  let x = (u - 0.5) * s.width;
  const y = (v - 0.5) * s.height;
  let z = 0;
  if (s.bend > 1e-4) {
    const R = s.width / (s.bend * Math.PI);
    const th = x / R;
    x = R * Math.sin(th);
    z = R * (Math.cos(th) - 1);
  }
  z += s.wave * 0.01 * s.width * Math.sin(3 * Math.PI * u + 1) * Math.sin(2 * Math.PI * v);
  return [x, y, z];
}

type V3 = [number, number, number];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => mul(a, 1 / Math.hypot(...a));

export interface OrbitFrame {
  eye: V3;
  right: V3;
  up: V3;
  back: V3; // from the target towards the eye
  viewProj: Float32Array; // column-major
}

export function orbitFrame(o: Orbit, aspect: number): OrbitFrame {
  const back: V3 = [Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch)];
  const target: V3 = [o.tx, o.ty, o.tz];
  const eye = add(target, mul(back, o.dist));
  const right = norm(cross([0, 1, 0], back));
  const up = cross(back, right);
  const near = Math.max(0.02, o.dist * 0.01), far = o.dist * 20 + 2000;
  const f = 1 / Math.tan(o.fov / 2);
  // view = rows (right, up, back) with translation −eye; proj = standard GL perspective.
  const v = [
    right[0], up[0], back[0], 0,
    right[1], up[1], back[1], 0,
    right[2], up[2], back[2], 0,
    -dot(right, eye), -dot(up, eye), -dot(back, eye), 1,
  ];
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += p[k * 4 + r] * v[c * 4 + k];
      m[c * 4 + r] = s;
    }
  return { eye, right, up, back, viewProj: m };
}

/** Ray through a device pixel (y down from the top-left). */
export function orbitRay(o: Orbit, px: number, py: number, vw: number, vh: number): { origin: V3; dir: V3 } {
  const fr = orbitFrame(o, vw / vh);
  const t = Math.tan(o.fov / 2);
  const nx = ((px / vw) * 2 - 1) * t * (vw / vh);
  const ny = (1 - (py / vh) * 2) * t;
  const dir = norm(add(add(mul(fr.right, nx), mul(fr.up, ny)), mul(fr.back, -1)));
  return { origin: fr.eye, dir };
}

/**
 * Cloth coordinates (x in warps from the left, y physical from the bottom)
 * under a device pixel, or null. Marches the ray against the bent surface.
 */
export function orbitPick(o: Orbit, s: Surface, px: number, py: number, vw: number, vh: number): [number, number] | null {
  const { origin, dir } = orbitRay(o, px, py, vw, vh);
  // Surface height at a world point (x, y), via the cylinder's inverse.
  const uvOf = (x: number, y: number): [number, number] | null => {
    let X = x;
    if (s.bend > 1e-4) {
      const R = s.width / (s.bend * Math.PI);
      if (Math.abs(x) > R) return null;
      X = R * Math.asin(x / R);
    }
    return [X / s.width + 0.5, y / s.height + 0.5];
  };
  const f = (t: number): number | null => {
    const p = add(origin, mul(dir, t));
    const uv = uvOf(p[0], p[1]);
    if (!uv) return null;
    return p[2] - clothSurface(s, uv[0], uv[1])[2];
  };
  const tMax = o.dist * 4 + Math.max(s.width, s.height) * 2;
  const N = 256;
  let prevT = 0, prev = f(0);
  for (let i = 1; i <= N; i++) {
    const t = (tMax * i) / N;
    const cur = f(t);
    if (prev !== null && cur !== null && Math.sign(prev) !== Math.sign(cur)) {
      let a = prevT, b = t, fa = prev;
      for (let k = 0; k < 30; k++) {
        const m = (a + b) / 2, fm = f(m)!;
        if (Math.sign(fm) === Math.sign(fa)) {
          a = m;
          fa = fm;
        } else b = m;
      }
      const p = add(origin, mul(dir, (a + b) / 2));
      const uv = uvOf(p[0], p[1])!;
      if (uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1) {
        prevT = t;
        prev = cur;
        continue;
      }
      return [uv[0] * s.width, uv[1] * s.height];
    }
    prevT = t;
    prev = cur;
  }
  return null;
}

/** Camera that shows the whole cloth face-on, leaving the insets (device px) free. */
export function fitOrbit(s: Surface, vw: number, vh: number, insetLeft = 0, insetRight = 0, insetTop = 0, insetBottom = 0): Orbit {
  const fov = (28 * Math.PI) / 180;
  const t = Math.tan(fov / 2);
  const aw = Math.max(1, vw - insetLeft - insetRight);
  const ah = Math.max(1, vh - insetTop - insetBottom);
  const distH = (s.height / 2 / (t * (ah / vh))) * 1.1;
  const distW = (s.width / 2 / (t * (aw / vh))) * 1.1;
  const dist = Math.max(distH, distW);
  // Shift so the cloth centres in the free area: px per unit at the target.
  const ppu = vh / (2 * dist * t);
  return { yaw: 0, pitch: 0, dist, tx: -((insetLeft - insetRight) / 2) / ppu, ty: (insetTop - insetBottom) / 2 / ppu, tz: 0, fov };
}

/**
 * Turn the camera to `yaw` so that the cloth turns in place. A fitted camera
 * looks beside the cloth (its insets shift the target by `fit.tx`); left
 * alone, half a turn would throw the cloth to the other side of the screen.
 * Close up the shift shrinks with the distance, so the spot looked at stays.
 */
export function turnTo(o: Orbit, yaw: number, fit: Orbit): void {
  const d = (fit.tx * o.dist) / fit.dist;
  o.tx += d * (Math.cos(yaw) - Math.cos(o.yaw));
  o.tz -= d * (Math.sin(yaw) - Math.sin(o.yaw));
  o.yaw = yaw;
}

/** Drag to orbit, right/shift drag to pan, wheel/pinch to zoom towards the pointer. */
export function attachOrbitControls(
  canvas: HTMLCanvasElement,
  o: Orbit,
  surface: () => Surface,
  getFit: () => Orbit,
  active: () => boolean,
  onChange: () => void,
  /** World point under a device pixel, replacing the cloth pick (the loom scene). */
  pickPoint?: (px: number, py: number) => V3 | null,
  /** Set the yaw some other way (e.g. turning in place). */
  setYaw: (yaw: number) => void = (yaw) => (o.yaw = yaw),
): void {
  const dpr = () => window.devicePixelRatio || 1;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let pan = false;
  const minDist = 2; // a few warps: single-thread level
  const zoomAt = (px: number, py: number, k: number) => {
    const fitD = getFit().dist;
    const nd = Math.min(fitD * 3, Math.max(minDist, o.dist * k));
    const kk = nd / o.dist;
    const custom = pickPoint?.(px, py);
    const hit = custom === undefined ? orbitPick(o, surface(), px, py, canvas.width, canvas.height) : null;
    const pt = custom ?? (hit ? clothSurface(surface(), hit[0] / surface().width, hit[1] / surface().height) : null);
    if (pt) {
      const [hx, hy, hz] = pt;
      // Keep the point under the pointer fixed: move the target towards it.
      o.tx = hx + (o.tx - hx) * kk;
      o.ty = hy + (o.ty - hy) * kk;
      o.tz = hz + (o.tz - hz) * kk;
    }
    o.dist = nd;
    onChange();
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active()) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 0.05 : 0.0018;
      zoomAt(e.offsetX * dpr(), e.offsetY * dpr(), Math.exp(e.deltaY * k));
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (e) => {
    if (!active()) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    pan = e.button === 2 || e.shiftKey;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  canvas.addEventListener('contextmenu', (e) => active() && e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !active()) return;
    const cur = { x: e.offsetX, y: e.offsetY };
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    if (pointers.size === 1) {
      if (pan) {
        const fr = orbitFrame(o, canvas.width / canvas.height);
        const ppu = canvas.height / (2 * o.dist * Math.tan(o.fov / 2)) / dpr();
        const m = add(mul(fr.right, -dx / ppu), mul(fr.up, dy / ppu));
        o.tx += m[0];
        o.ty += m[1];
        o.tz += m[2];
      } else {
        setYaw(o.yaw - dx * 0.006);
        o.pitch = Math.max(-1.35, Math.min(1.35, o.pitch + dy * 0.006));
      }
      onChange();
    }
    pointers.set(e.pointerId, cur);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) zoomAt(((a.x + b.x) / 2) * dpr(), ((a.y + b.y) / 2) * dpr(), pinch / d);
      pinch = d;
    }
  });
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinch = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', () => {
    if (!active()) return;
    Object.assign(o, getFit());
    onChange();
  });
}
