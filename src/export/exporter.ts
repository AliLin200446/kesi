/**
 * Output (SPEC §5.4 / §9): front, back and backlit images up to 4K, the
 * data card, and the 3D video. Frames are rendered at a fixed size and a
 * virtual time, one after another, into the WebGL canvas resized for the
 * export (the screen is covered meanwhile), so nothing depends on the
 * display's frame rate. Video: WebCodecs H.264 via Mediabunny (Chrome).
 */
// Mediabunny is loaded only when a video is exported (it is most of the bundle otherwise).
const mb = () => import('mediabunny');
import { fitOrbit, type Orbit, type Surface } from '../interact/orbit';
import { VIDEO_FPS, VIDEO_SECONDS, videoShot } from './video-script';
import { drawDataCard, type CardInput } from './data-card';

export interface ExportHost {
  canvas: HTMLCanvasElement;
  surface(): Surface;
  /** Render one frame into the canvas at its current size. */
  render(orbit: Orbit, backlight: number): void;
  /**
   * On the loom (Phase 7b): one frame at its current size. `t` null: a still
   * of the finished cloth on the loom; else the video time in seconds.
   */
  renderLoom?(t: number | null, backlight: number): void;
}

/** 织机上 on the loom or 下机 off the loom. */
export type ExportScene = 'loom' | 'off';

export const EXPORT_SIZES = { '1080p': [1920, 1080], '4K': [3840, 2160] } as const;
export type ExportSize = keyof typeof EXPORT_SIZES;
export type ImageView = 'front' | 'back' | 'backlit';

async function withSize<T>(host: ExportHost, w: number, h: number, fn: () => Promise<T>): Promise<T> {
  const c = host.canvas;
  const [ow, oh] = [c.width, c.height];
  c.width = w;
  c.height = h;
  try {
    return await fn();
  } finally {
    c.width = ow;
    c.height = oh;
  }
}

/** Camera for a still: the whole cloth face-on (front, backlit) or from behind (back). */
export function stillOrbit(s: Surface, w: number, h: number, view: ImageView): Orbit {
  const o = fitOrbit(s, w, h);
  if (view === 'back') o.yaw = Math.PI;
  return o;
}

export function exportImage(host: ExportHost, size: ExportSize, view: ImageView, scene: ExportScene = 'off'): Promise<Blob> {
  const [w, h] = EXPORT_SIZES[size];
  return withSize(host, w, h, () => {
    // The back cannot be seen on the loom: a back still is always off the loom.
    if (scene === 'loom' && view !== 'back' && host.renderLoom) host.renderLoom(null, view === 'backlit' ? 1 : 0);
    else host.render(stillOrbit(host.surface(), w, h, view), view === 'backlit' ? 1 : 0);
    return new Promise<Blob>((res, rej) => host.canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'));
  });
}

export async function dataCardBlob(inp: CardInput): Promise<Blob> {
  const scale = 2;
  const c = new OffscreenCanvas(1600 * scale, 1000 * scale);
  drawDataCard(c.getContext('2d') as unknown as CanvasRenderingContext2D, inp, scale);
  return c.convertToBlob({ type: 'image/png' });
}

export async function canExportVideo(size: ExportSize): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  const [width, height] = EXPORT_SIZES[size];
  const { canEncodeVideo, QUALITY_HIGH } = await mb();
  return canEncodeVideo('avc', { width, height, quality: QUALITY_HIGH });
}

/**
 * The 20–30 s video (C6): every frame rendered at t = f / fps, so the file
 * plays at the full rate whatever the render time. `onProgress(f, n)`;
 * aborting cancels the output and rejects.
 */
export function exportVideo(
  host: ExportHost, size: ExportSize, onProgress: (f: number, n: number) => void, signal: AbortSignal, scene: ExportScene = 'off',
): Promise<Blob> {
  const [w, h] = EXPORT_SIZES[size];
  return withSize(host, w, h, async () => {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } = await mb();
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const source = new CanvasSource(host.canvas, { codec: 'avc', quality: QUALITY_HIGH, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: VIDEO_FPS });
    try {
      await output.start();
      const fit = fitOrbit(host.surface(), w, h);
      const n = VIDEO_SECONDS * VIDEO_FPS;
      for (let f = 0; f < n; f++) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        if (scene === 'loom' && host.renderLoom) host.renderLoom(f / VIDEO_FPS, 0);
        else {
          const shot = videoShot(f / VIDEO_FPS, fit);
          host.render(shot.orbit, shot.backlight);
        }
        await source.add(f / VIDEO_FPS, 1 / VIDEO_FPS);
        onProgress(f + 1, n);
      }
      await output.finalize();
    } catch (err) {
      // Close the encoder on any failure or cancel, then pass the error on.
      if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
      throw err;
    }
    return new Blob([target.buffer!], { type: 'video/mp4' });
  });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
