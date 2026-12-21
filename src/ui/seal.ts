/**
 * The seal (印章) stamped in a corner of the finished piece and of a mounted
 * scroll. Ali will supply the author's name seal; until then this stands in
 * for it: 缂丝 in white characters (白文) on madder. To use the real seal,
 * replace SEAL_SVG (DOM) and drawSeal (canvas exports) — nothing else
 * refers to its contents.
 */

const MADDER = '#a23e31';
const PAPER = '#f1ece2';

/** Inline SVG for the page (the page's fonts apply inside it). */
export const SEAL_SVG = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="3" y="3" width="94" height="94" rx="6" fill="${MADDER}"/>
  <rect x="9" y="9" width="82" height="82" rx="3" fill="none" stroke="${PAPER}" stroke-width="2.2"/>
  <text x="70" y="50" font-size="37" fill="${PAPER}" text-anchor="middle" font-family="'Noto Serif SC','Songti SC',serif" font-weight="500" dominant-baseline="central">缂</text>
  <text x="30" y="50" font-size="37" fill="${PAPER}" text-anchor="middle" font-family="'Noto Serif SC','Songti SC',serif" font-weight="500" dominant-baseline="central">丝</text>
</svg>`;

/** The same seal on a canvas, `size` px square with its top-left at (x, y). */
export function drawSeal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const k = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = MADDER;
  roundRect(ctx, 3, 3, 94, 94, 6);
  ctx.fill();
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 2.2;
  roundRect(ctx, 9, 9, 82, 82, 3);
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 37px 'Noto Serif SC', 'Songti SC', serif`;
  ctx.fillText('缂', 70, 50);
  ctx.fillText('丝', 30, 50);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
