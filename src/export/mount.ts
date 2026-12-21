/**
 * Hanging-scroll mount (立轴装裱) for exported stills, optional and off by
 * default (UX brief, step 3). The woven cloth is the 画心; around it a silk
 * border (绫边), above it a title panel (引首) and the upper mount (天头),
 * below it the lower mount (地头), with the top stave (天杆) and the roller
 * (地杆) whose ends (轴头) stand out at the sides.
 *
 * The mount is a frame drawn in flat colours, not a weave: nothing in it
 * pretends to be woven silk (no textures). Proportions are a visual choice
 * after common hanging-scroll layouts (天头 about twice the 地头), not a
 * measured standard.
 */

export interface Rect { x: number; y: number; w: number; h: number }

export interface ScrollLayout {
  width: number;
  height: number;
  cloth: Rect; // 画心: the cloth, at its own pixel size
  border: Rect; // 绫边 around the cloth
  title: Rect; // 引首 above the cloth
  top: Rect; // 天头 (from the stave to the title)
  stave: Rect; // 天杆
  roller: Rect; // 地杆
  knobs: [Rect, Rect]; // 轴头
}

/** Layout for a cloth image of iw × ih px. */
export function scrollLayout(iw: number, ih: number): ScrollLayout {
  const u = Math.max(iw, ih * 0.8) / 100; // one unit: a hundredth of the cloth's larger side
  const side = 9 * u; // 绫边 left and right
  const width = Math.round(iw + 2 * side);
  const staveH = 2.2 * u;
  const topH = 30 * u; // 天头
  const titleH = 22 * u; // 引首
  const gap = 2.5 * u; // narrow 绫 between the 引首 and the cloth
  const bottomH = 15 * u; // 地头
  const rollerH = 3.4 * u;
  let y = 0;
  const stave = { x: 0, y, w: width, h: staveH };
  y += staveH;
  const top = { x: 0, y, w: width, h: topH };
  y += topH;
  const title = { x: side, y, w: iw, h: titleH };
  y += titleH + gap;
  const cloth = { x: Math.round(side), y: Math.round(y), w: iw, h: ih };
  y += ih;
  const border = { x: side - 0.7 * u, y: title.y - 0.7 * u, w: iw + 1.4 * u, h: cloth.y + ih - title.y + 1.4 * u };
  y += bottomH;
  const roller = { x: 0, y, w: width, h: rollerH };
  const knobW = 4 * u, knobH = rollerH * 1.5;
  const knobs: [Rect, Rect] = [
    { x: -knobW, y: y - (knobH - rollerH) / 2, w: knobW, h: knobH },
    { x: width, y: y - (knobH - rollerH) / 2, w: knobW, h: knobH },
  ];
  y += rollerH;
  return { width, height: Math.ceil(y), cloth, border, title, top, stave, roller, knobs };
}

/** Mount colours: greyed dye colours, like the interface. Aesthetic choices. */
export const MOUNT_COLOURS = {
  ling: '#c4c9c2', // 绫: greyed celadon
  lingEdge: '#a7ada6',
  title: '#ebe5d6', // 引首: moon white
  ink: '#2b2c31',
  wood: '#3b2c22',
  knob: '#6b5440',
  wall: '#ebe8e1',
} as const;

export interface MountText { zh: string; en: string }

/**
 * Draw the mounted scroll. The canvas must be `layout.width + 2 * margin` by
 * `layout.height + 2 * margin`; `margin` leaves room for the 轴头 and the wall.
 */
export function drawScroll(
  ctx: CanvasRenderingContext2D,
  cloth: CanvasImageSource,
  L: ScrollLayout,
  margin: number,
  text: MountText,
  seal?: (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void,
): void {
  const C = MOUNT_COLOURS;
  ctx.save();
  ctx.fillStyle = C.wall;
  ctx.fillRect(0, 0, L.width + 2 * margin, L.height + 2 * margin);
  ctx.translate(margin, margin);
  // A faint shadow on the wall behind the scroll.
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(L.width * 0.01, L.height * 0.006, L.width, L.height);
  // 绫: the whole mount.
  ctx.fillStyle = C.ling;
  ctx.fillRect(0, L.stave.h, L.width, L.roller.y - L.stave.h);
  // 绫边: a narrow darker frame round the 引首 and the cloth.
  ctx.fillStyle = C.lingEdge;
  ctx.fillRect(L.border.x, L.border.y, L.border.w, L.border.h);
  // 引首.
  ctx.fillStyle = C.title;
  ctx.fillRect(L.title.x, L.title.y, L.title.w, L.title.h);
  const fs = L.title.h * 0.3;
  ctx.fillStyle = C.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `300 ${fs}px 'Noto Serif SC', 'Songti SC', serif`;
  ctx.fillText(spaced(text.zh), L.title.x + L.title.w / 2, L.title.y + L.title.h * 0.42);
  ctx.font = `${fs * 0.36}px 'Cormorant Garamond', Georgia, serif`;
  ctx.fillStyle = 'rgba(43,44,49,0.7)';
  ctx.fillText(text.en, L.title.x + L.title.w / 2, L.title.y + L.title.h * 0.74);
  if (seal) {
    const s = L.title.h * 0.26;
    seal(ctx, L.title.x + L.title.w - s * 1.5, L.title.y + L.title.h - s * 1.4, s);
  }
  // 画心: the cloth.
  ctx.drawImage(cloth, L.cloth.x, L.cloth.y, L.cloth.w, L.cloth.h);
  // 天杆 and 地杆 with 轴头.
  ctx.fillStyle = C.wood;
  ctx.fillRect(L.stave.x, L.stave.y, L.stave.w, L.stave.h);
  ctx.fillRect(L.roller.x, L.roller.y, L.roller.w, L.roller.h);
  ctx.fillStyle = C.knob;
  for (const k of L.knobs) ctx.fillRect(k.x, k.y, k.w, k.h);
  // The hanging cord, up from the stave.
  ctx.strokeStyle = C.wood;
  ctx.lineWidth = Math.max(1, L.stave.h * 0.18);
  ctx.beginPath();
  ctx.moveTo(L.width * 0.38, 0);
  ctx.lineTo(L.width / 2, -margin * 0.7);
  ctx.lineTo(L.width * 0.62, 0);
  ctx.stroke();
  ctx.restore();
}

const spaced = (s: string) => [...s].join(' ');
