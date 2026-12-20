/**
 * The exported 3D video (SPEC §5.4, C6): orbit → backlight → turn over to
 * the tails on the back. A pure function of virtual time, so every frame is
 * rendered at its own timestamp and the video never drops a frame.
 */
import type { Orbit } from '../interact/orbit';

export const VIDEO_SECONDS = 24;
export const VIDEO_FPS = 30;

export interface Shot {
  orbit: Orbit;
  backlight: number;  // 0 front-lit .. 1 held against the light
}

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Timeline, seconds:
 *  0–8    orbit from left to right of the face, slowly closing in;
 *  8–15   the light moves behind the cloth: slits light up as dotted lines;
 *  15–16.5 light back in front, while the turn over begins (16–19.5, half a turn);
 *  19.5–24 drift closer over the tails.
 * `fit` is the face-on camera that shows the whole cloth at the export size.
 */
export function videoShot(t: number, fit: Orbit): Shot {
  const a = smooth(0, 8, t), b = smooth(8, 10, t), c = smooth(15, 16.5, t), d = smooth(16, 19.5, t), e = smooth(19.5, 24, t);
  let yaw = mix(-0.5, 0.5, a);
  yaw = mix(yaw, 0.15, smooth(8, 15, t));
  yaw = mix(yaw, Math.PI - 0.25, d);
  yaw = mix(yaw, Math.PI - 0.1, e);
  const pitch = mix(mix(0.16, 0.06, a), 0.1, d);
  const dist = fit.dist * mix(mix(mix(1.0, 0.8, a), 0.7, smooth(8, 15, t)), 0.55, Math.max(d * 0.5, e));
  return {
    orbit: { ...fit, yaw, pitch, dist, tx: fit.tx * (1 - a), ty: fit.ty, tz: fit.tz },
    backlight: b * (1 - c),
  };
}

/**
 * The video on the loom (Phase 7b), 24 s: the whole cloth woven in 0–19 s
 * (fast playback: shuttles slide), a beat on the finished cloth, then in
 * 20–23.5 s it comes off the loom (view blend m 0 → 1). The camera drifts a
 * little round the loom while weaving. Timings are visual choices.
 */
export function loomVideoShot(t: number): { progress: number | null; m: number; yaw: number } {
  const ease = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    return c * c * (3 - 2 * c);
  };
  const progress = t < 19 ? t / 19 : null;
  const m = ease((t - 20) / 3.5);
  const yaw = -0.3 + 0.6 * ease(t / 20);
  return { progress, m, yaw };
}
