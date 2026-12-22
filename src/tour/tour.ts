/**
 * ?tour=1: a 30-second scripted tour for a screen recording (1920×1080).
 * A soft cursor moves and clicks; every action is a synthetic event sent to
 * the real interface (buttons, the canvas, keys), so what is recorded is the
 * piece itself, not a mock-up. Each step starts at a fixed time from the
 * start (`at`), so the pace is the same on every play; the drawing, the
 * choices and the cloth are the same every time. Idle and "Still there?"
 * are off while it plays (main.ts); it ends on the finished screen and
 * stays there (no loop).
 *
 *   0–3 s    the first screen weaves the sample cloud itself; click Begin
 *   3–8 s    ① a thread, ] ] ] for a bigger brush, a stalk up from the bottom edge, a fill
 *   8–14 s   ② 掼 on a block, 长短戗 on a boundary, the slit / join samples
 *   14–22 s  ③ on the loom: the first passes slowly, then faster ("Slit" at the
 *            stalk, 戗 and 掼 as they are woven), the camera following the shuttle
 *   22–27 s  off the loom: turn, hold to the light, turn over
 *   27–30 s  the finished screen and the record card; the address in the corner
 */

import type { ChoiceKey } from '../weave/guide';

export interface TourHooks {
  /** Cell units (warp, row; row 0 at the bottom) to css px, in ① and ②. */
  cellToCss(w: number, r: number): [number, number];
  drawing(): { warps: number; rows: number; cells: Uint8Array; palette: Uint8Array };
  /** While held, the end of the weave does not open the finished screen. */
  holdFinish(on: boolean): void;
  showFinish(): void;
  /** Turn the camera off the loom by `yaw` radians over `ms` (an orbit, as a visitor would drag it). */
  swing(yaw: number, ms: number): Promise<void>;
  // ---- the long tour (long.ts) ----
  /** ③ with the cloth finished and off the loom at once, front lit. */
  showCloth(): void;
  /** The finished cloth held to the light, `rows` rows of it filling the height, centred on a cell. */
  closeUp(w: number, r: number, rows: number): void;
  /** Weave the boundary chosen in ② another way, on the cloth as it is shown now. */
  reweave(key: ChoiceKey): void;
  /** Another stage at once, without the usual fade (the tour covers the change). */
  cut(to: 'tech' | 'weave'): void;
  /** Back to the first screen, everything reset, the loom weaving the sample. */
  rewind(): void;
  /** ③ has woven its last pass. */
  woven(): boolean;
  /** What the cloth is, as a number: colours, slits and joins of every cell. */
  clothKey(): number;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
export const $ = <T extends Element = HTMLElement>(sel: string) => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`tour: ${sel} not found`);
  return el;
};
/** Wait (up to 2 s) for an element that a stage change is still putting on screen. */
export async function find<T extends Element = HTMLElement>(sel: string): Promise<T> {
  for (let i = 0; i < 40; i++) {
    const el = document.querySelector<T>(sel);
    if (el && (!(el instanceof HTMLElement) || el.offsetParent !== null || getComputedStyle(el).position === 'fixed')) return el;
    await sleep(50);
  }
  return $<T>(sel);
}
const centre = (el: Element): [number, number] => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

/** The drawn cursor, and the events it sends to whatever is under it. */
export class Cursor {
  readonly el: HTMLElement;
  x = 0;
  y = 0;
  private over: Element | null = null;
  private buttons = 0;
  /** A drag keeps sending to where it began (pointer capture). */
  private captured: Element | null = null;

  constructor(x: number, y: number) {
    this.el = document.createElement('div');
    this.el.id = 'tour-cursor';
    document.body.appendChild(this.el);
    this.x = x;
    this.y = y;
    this.paint();
  }

  private paint(): void {
    this.el.style.translate = `${this.x.toFixed(1)}px ${this.y.toFixed(1)}px`; // not transform: the press `scale` would scale it
  }

  private send(type: string, target: Element, extra: PointerEventInit = {}): void {
    const init: PointerEventInit = {
      bubbles: !['pointerenter', 'pointerleave', 'mouseenter', 'mouseleave'].includes(type), cancelable: true, composed: true, view: window,
      clientX: this.x, clientY: this.y, screenX: this.x, screenY: this.y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: this.buttons, ...extra,
    };
    target.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, init) : new MouseEvent(type, init));
  }

  private target(): Element {
    return this.captured ?? document.elementFromPoint(this.x, this.y) ?? document.body;
  }

  /** The element and its ancestors, innermost first. */
  private static chain(el: Element | null): Element[] {
    const out: Element[] = [];
    for (let e = el; e; e = e.parentElement) out.push(e);
    return out;
  }

  /** Over / out to the innermost element, enter / leave to each element entered
   * or left (pointer and mouse both), as a real mouse sends them; `.tour-hover`
   * stands in for :hover, which synthetic events cannot set. */
  private moved(): void {
    const t = this.target();
    if (t !== this.over) {
      const was = Cursor.chain(this.over), now = Cursor.chain(t);
      const left = was.filter((e) => !now.includes(e)), entered = now.filter((e) => !was.includes(e)).reverse();
      if (this.over) {
        this.send('pointerout', this.over);
        this.send('mouseout', this.over);
      }
      for (const e of left) {
        e.classList.remove('tour-hover');
        this.send('pointerleave', e);
        this.send('mouseleave', e);
      }
      this.send('pointerover', t);
      this.send('mouseover', t);
      for (const e of entered) {
        if (e instanceof HTMLButtonElement || e.classList.contains('gcard')) e.classList.add('tour-hover');
        this.send('pointerenter', e);
        this.send('mouseenter', e);
      }
      this.over = t;
    }
    this.send('pointermove', t);
    this.send('mousemove', t);
  }

  /** Move straight to (x, y) with one move event (a stroke's sample points). */
  jump(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.paint();
    this.moved();
  }

  remove(): void {
    this.el.remove();
    for (const e of document.querySelectorAll('.tour-hover')) e.classList.remove('tour-hover');
  }

  /** Glide to (x, y) over `ms`, sending moves every frame. */
  async to(x: number, y: number, ms: number): Promise<void> {
    const x0 = this.x, y0 = this.y, t0 = performance.now();
    for (;;) {
      const f = Math.min(1, (performance.now() - t0) / ms);
      const e = ease(f);
      this.x = x0 + (x - x0) * e;
      this.y = y0 + (y - y0) * e;
      this.paint();
      this.moved();
      if (f >= 1) return;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  async toEl(el: Element, ms: number, dx = 0, dy = 0): Promise<void> {
    const [x, y] = centre(el);
    await this.to(x + dx, y + dy, ms);
  }

  private ripple(): void {
    const r = document.createElement('div');
    r.className = 'tour-ripple';
    r.style.translate = `${this.x.toFixed(1)}px ${this.y.toFixed(1)}px`;
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 900);
  }

  down(): void {
    const t = this.target();
    this.buttons = 1;
    this.el.classList.add('down');
    this.ripple();
    this.send('pointerdown', t, { buttons: 1 });
    this.send('mousedown', t, { buttons: 1 });
    if (t instanceof HTMLCanvasElement) this.captured = t;
  }

  up(): void {
    const t = this.target();
    this.buttons = 0;
    this.el.classList.remove('down');
    this.send('pointerup', t, { buttons: 0 });
    this.send('mouseup', t, { buttons: 0 });
    const wasCaptured = !!this.captured;
    this.captured = null;
    // A click lands where the press began and ended (not after a drag on the canvas).
    if (!wasCaptured || document.elementFromPoint(this.x, this.y) === t) this.send('click', t, { buttons: 0 });
  }

  async click(hold = 90): Promise<void> {
    this.down();
    await sleep(hold);
    this.up();
  }

  key(k: string): void {
    for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));
  }

  fade(on: boolean): void {
    this.el.classList.toggle('on', on);
  }
}

/** The palette index nearest an RGB colour (of those in the drawing, if `cells` is given). */
export function nearest(pal: Uint8Array, rgb: [number, number, number], cells?: Uint8Array): number {
  const used = cells ? new Set(cells) : null;
  let best = 0, bd = Infinity;
  for (let i = 0; i < pal.length / 3; i++) {
    if (used && !used.has(i)) continue;
    const d = (pal[i * 3] - rgb[0]) ** 2 + (pal[i * 3 + 1] - rgb[1]) ** 2 + (pal[i * 3 + 2] - rgb[2]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** The centre of the cell of colour `c` nearest the middle of that colour's extent. */
export function cellOf(d: ReturnType<TourHooks['drawing']>, c: number): [number, number] {
  let w0 = Infinity, r0 = Infinity, w1 = -1, r1 = -1;
  for (let r = 0; r < d.rows; r++)
    for (let w = 0; w < d.warps; w++)
      if (d.cells[r * d.warps + w] === c) { w0 = Math.min(w0, w); r0 = Math.min(r0, r); w1 = Math.max(w1, w); r1 = Math.max(r1, r); }
  const mw = (w0 + w1) / 2, mr = (r0 + r1) / 2;
  let best: [number, number] = [mw, mr], bd = Infinity;
  for (let r = r0; r <= r1; r++)
    for (let w = w0; w <= w1; w++)
      if (d.cells[r * d.warps + w] === c) {
        const dd = (w - mw) ** 2 + (r - mr) ** 2;
        if (dd < bd) { bd = dd; best = [w + 0.5, r + 0.5]; }
      }
  return best;
}

export async function runTour(h: TourHooks): Promise<void> {
  h.holdFinish(true);
  const t0 = performance.now();
  /** Wait until `s` seconds from the start (a step that runs late shortens the next wait). */
  const at = async (s: number) => {
    const ms = t0 + s * 1000 - performance.now();
    if (ms > 0) await sleep(ms);
    // A step that ran past its mark shows here (the recording's timing check).
    else if (ms < -40) console.info(`tour: the ${s} s mark was reached ${(-ms / 1000).toFixed(2)} s late`);
  };
  const cur = new Cursor(window.innerWidth * 0.62, window.innerHeight * 0.72);
  try {
    await play(h, cur, at);
    console.info(`tour: done in ${((performance.now() - t0) / 1000).toFixed(2)} s`);
  } catch (e) {
    cur.remove();
    throw e;
  }
}

async function play(h: TourHooks, cur: Cursor, at: (s: number) => Promise<void>): Promise<void> {
  await sleep(50);
  cur.fade(true);

  // ---- 0–3 s: the first screen, weaving itself; Begin ----
  await at(1.0);
  await cur.toEl(await find('#idle .begin'), 900);
  await at(2.1);
  await cur.click();

  // ---- 3–8 s: ① a thread, a bigger brush, a stroke, a fill ----
  // (Begin fades to ① in 0.5 s.)
  await at(2.75);
  const d0 = h.drawing();
  const ochre = nearest(d0.palette, [184, 140, 62]);
  const madder = nearest(d0.palette, [150, 70, 55], d0.cells); // the red curl
  await cur.toEl(await find(`#left .swatches > :nth-child(${ochre + 1})`), 450);
  await cur.click();
  // A gold stalk rising from the bottom edge, below the cloud's tail: the
  // weave begins at the bottom, so its long upright edges are the first slits
  // woven on the loom in ③.
  const W = d0.warps, R = d0.rows;
  const path: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    path.push([W * (0.17 + 0.05 * Math.sin(u * Math.PI * 0.9)), R * (0.015 + 0.29 * u)]);
  }
  const [sx, sy] = h.cellToCss(path[0][0], path[0][1]);
  await cur.to(sx, sy, 420);
  for (let i = 0; i < 3; i++) {
    cur.key(']'); // the brush circle grows
    await sleep(140);
  }
  await sleep(120);
  cur.down();
  // One move per path point, so the cells painted never depend on the frame rate.
  for (const [w, r] of path.slice(1)) {
    await sleep(34);
    const [x, y] = h.cellToCss(w, r);
    cur.jump(x, y);
  }
  cur.up();
  // Fill: the tool, then the red curl, which turns gold.
  await cur.toEl(await find('#left .main-tools button:nth-child(2)'), 420);
  await cur.click();
  const [cw, cr] = cellOf(h.drawing(), madder);
  const [hx, hy] = h.cellToCss(cw, cr);
  await cur.to(hx, hy, 480);
  await sleep(80);
  await cur.click();
  await sleep(300);
  await cur.toEl(await find('#stepnav .next'), 420);
  await cur.click();

  // ---- 8–14 s: ② 掼 on the block, 长短戗 on a boundary, the slit / join samples ----
  await at(7.6);
  const card = (zh: string) => find(`#guide .gcard[aria-label^="${zh}"]`);
  await cur.toEl(await card('掼'), 450);
  await cur.click(); // the cloth is rewoven at once; the magnifier shows the bands
  await at(9.3);
  await cur.toEl(await find('#guide .next'), 380);
  await cur.click(); // the line moves to the boundary
  await at(10.6);
  await cur.toEl(await card('长短戗'), 380);
  await cur.click(); // teeth along the boundary
  await at(11.6);
  // The next boundary, by its dot on the cloth.
  const dots = [...document.querySelectorAll<HTMLElement>('#guide-lines .dot')];
  const nextBoundary = dots.find((b) => /a boundary, place 4 of/.test(b.getAttribute('aria-label') ?? '')) ?? dots.find((b) => /a boundary/.test(b.getAttribute('aria-label') ?? ''));
  if (nextBoundary) {
    await cur.toEl(nextBoundary, 420);
    await cur.click();
  }
  await at(12.9);
  await cur.toEl(await card('搭梭'), 380); // hover: the slit / join samples, side by side
  await at(13.5);
  await cur.toEl(await find('#stepnav .next'), 380);
  await cur.click();

  // ---- 14–22 s: ③ on the loom ----
  // The shuttles drop; the first passes are slow (the paced weave), "Slit" is
  // named at the stalk's edges. The cursor stays out of the way.
  await at(14.6);
  await cur.to(window.innerWidth * 0.5, window.innerHeight * 0.9, 900);
  await at(18.4);
  const rush = $('#viewbar .rush');
  if (!rush.hidden) {
    await cur.toEl(rush, 450);
    await cur.click(); // faster to the end (about 2.5 s)
  }
  await cur.toEl(await find('.panel.weave [data-t="follow"]'), 520); // the panel comes back as the cursor nears
  await cur.click(); // the camera follows the shuttle
  await cur.to(window.innerWidth * 0.5, window.innerHeight * 0.62, 600);

  // ---- 22–27 s: off the loom: turn, hold to the light, turn over ----
  await at(21.9);
  await cur.toEl(await find('.panel.weave [data-v="off"]'), 480);
  await cur.click(); // 1.6 s off the loom
  await cur.to(window.innerWidth * 0.66, window.innerHeight * 0.55, 700);
  await at(23.5);
  await h.swing(0.55, 800); // turn around the cloth (once the move off the loom has ended)
  await cur.toEl(await find('#viewbar .status'), 380);
  await cur.click(); // the view switches open
  await sleep(220);
  await cur.toEl(await find('#viewbar [data-t="backlit"]'), 320);
  await cur.click(); // held to the light: the slits shine through
  await at(26.0);
  await cur.toEl(await find('#viewbar [data-t="flipped"]'), 320);
  await cur.click(); // turned over: the thread tails on the back
  await sleep(250);
  await cur.toEl(await find('#viewbar .status'), 300);
  await cur.click(); // the view menu closes again, so the last frame is clean

  // ---- 27–30 s: finished ----
  await at(27.4);
  cur.fade(false);
  setTimeout(() => cur.remove(), 500);
  h.holdFinish(false);
  h.showFinish();
  await at(29.2);
  // The address shown is the one the page is served from, and only a public
  // site's own: none on localhost or a *.vercel.app address (previews, and
  // the submission address, whose pictures must carry no address).
  if (/^localhost$|^[\d.:[\]]+$|\.vercel\.app$/.test(location.hostname)) return;
  const url = document.createElement('div');
  url.id = 'tour-url';
  url.textContent = location.hostname;
  document.body.appendChild(url);
  requestAnimationFrame(() => url.classList.add('on'));
}
