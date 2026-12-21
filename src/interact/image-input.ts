/**
 * Any image as the 画稿: drag & drop onto the page, or pick a file.
 * Decoded in the browser, downscaled so its long side is at most
 * MAX_SOURCE_SIDE (the loom grid is at most 480 × 300, so more pixels only
 * slow the area resample down), flattened onto white if it has alpha.
 */
import type { RGBAImage } from '../weave/resample';

export const MAX_SOURCE_SIDE = 1600;

export async function decodeImage(blob: Blob): Promise<RGBAImage> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, MAX_SOURCE_SIDE / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * k));
  const height = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; // transparent areas read as undyed ground, not black
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const data = ctx.getImageData(0, 0, width, height).data;
  return { width, height, data };
}

/**
 * Wire drag & drop on the whole window. `onImage` gets the decoded image
 * and the file name; `onError` gets a message for anything that fails.
 */
export function attachImageDrop(
  overlay: HTMLElement,
  onImage: (img: RGBAImage, name: string) => void,
  onError: (msg: string) => void,
): void {
  let depth = 0;
  const show = (on: boolean) => overlay.classList.toggle('on', on);
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    show(true);
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) show(false);
  });
  window.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    show(false);
    const file = Array.from(e.dataTransfer!.files).find((f) => f.type.startsWith('image/'));
    if (!file) {
      onError('Not an image file.');
      return;
    }
    await loadFile(file, onImage, onError);
  });
}

export async function loadFile(
  file: Blob & { name?: string },
  onImage: (img: RGBAImage, name: string) => void,
  onError: (msg: string) => void,
  name?: string,
): Promise<void> {
  let img: RGBAImage;
  try {
    img = await decodeImage(file);
  } catch (err) {
    onError(`Could not read this image (${(err as Error).message}).`);
    return;
  }
  // Outside the try: a failure while weaving is not a decoding error.
  onImage(img, name ?? file.name ?? 'image');
}

/** Open a file picker; resolves after the chosen image is handled. */
export function pickImage(
  onImage: (img: RGBAImage, name: string) => void,
  onError: (msg: string) => void,
  onClose?: () => void, // the picker closed (file chosen or cancelled)
): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    onClose?.();
  };
  input.addEventListener('change', () => {
    close();
    const f = input.files?.[0];
    if (f) void loadFile(f, onImage, onError);
  });
  input.addEventListener('cancel', close);
  // Browsers without the cancel event: the window gets focus back when the picker closes.
  window.addEventListener('focus', () => setTimeout(close, 400), { once: true });
  input.click();
}
