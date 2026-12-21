/**
 * ② the place being asked about, always shown (no hover needed): a fine
 * leader line from that place on the cloth to the question in the right
 * column, a magnifier (3×) beside it on the line, and small dots on the
 * other places the guide asks about. Clicking a dot moves the question
 * there; the line and the magnifier fade out, move, and fade back in.
 *
 * The magnifier copies the WebGL canvas right after a frame is drawn
 * (main.ts calls `frame` in the same task as the render), so it shows the
 * real cloth: slits, joins, qiang teeth, as woven. Nothing is drawn by hand.
 */

export interface OverlayPlace {
  key: string;
  /** Css px on screen. */
  at: [number, number];
  label: string;
}

export interface OverlayFrame {
  current: OverlayPlace | null;
  others: OverlayPlace[];
  /** Where the line ends: just left of the question's label, css px. */
  end: [number, number] | null;
  /** Keep the magnifier left of this x (the right column's edge), css px. */
  maxX: number;
}

const MAG = 176; // css px
const ZOOM = 3;
const FADE_OUT = 380;

export class GuideOverlay {
  readonly el: HTMLElement;
  private svg: SVGSVGElement;
  private path: SVGPathElement;
  private ring: SVGCircleElement;
  private tip: SVGCircleElement;
  private mag: HTMLElement;
  private magCanvas: HTMLCanvasElement;
  private dotsEl: HTMLElement;
  private dots = new Map<string, HTMLButtonElement>();
  private shownKey: string | null = null;
  private moving = false;
  private timer = 0;

  constructor(host: HTMLElement, private onPick: (key: string) => void, private markDirty: () => void) {
    this.el = document.createElement('div');
    this.el.id = 'guide-lines';
    this.el.innerHTML = `
      <svg class="leader" aria-hidden="true"><path></path><circle class="ring" r="7"></circle><circle class="tip" r="2.5"></circle></svg>
      <div class="mag" aria-hidden="true"><canvas></canvas></div>
      <div class="dots" role="group" aria-label="Other places to choose for"></div>`;
    host.appendChild(this.el);
    this.svg = this.el.querySelector('svg')!;
    this.path = this.svg.querySelector('path')!;
    this.ring = this.svg.querySelector('.ring')!;
    this.tip = this.svg.querySelector('.tip')!;
    this.mag = this.el.querySelector('.mag')!;
    this.magCanvas = this.mag.querySelector('canvas')!;
    this.dotsEl = this.el.querySelector('.dots')!;
  }

  hide(): void {
    this.el.classList.add('off');
  }

  /** Call right after the cloth is rendered (same task), with where things are now. */
  frame(f: OverlayFrame, source: HTMLCanvasElement): void {
    this.el.classList.remove('off');
    this.syncDots(f);
    const key = f.current?.key ?? null;
    if (key !== this.shownKey) {
      if (this.shownKey === null || key === null) {
        // First place (or none left): no move to show, just fade in.
        this.shownKey = key;
      } else if (!this.moving) {
        this.moving = true;
        this.el.classList.add('moving');
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => {
          this.moving = false;
          this.shownKey = null; // take whatever is current at the next frame
          this.el.classList.remove('moving');
          this.markDirty();
        }, FADE_OUT);
      }
    }
    if (this.moving) return; // hold still while fading out
    this.shownKey = key;
    const cur = f.current;
    this.el.classList.toggle('empty', !cur || !f.end);
    if (!cur || !f.end) return;
    this.place(cur.at, f.end, f.maxX);
    this.magnify(source, cur.at);
  }

  private syncDots(f: OverlayFrame): void {
    const want = new Set(f.others.map((o) => o.key));
    for (const [k, b] of this.dots) if (!want.has(k)) { b.remove(); this.dots.delete(k); }
    for (const o of f.others) {
      let b = this.dots.get(o.key);
      if (!b) {
        b = document.createElement('button');
        b.className = 'dot';
        b.onclick = () => this.onPick(o.key);
        this.dotsEl.appendChild(b);
        this.dots.set(o.key, b);
      }
      b.setAttribute('aria-label', o.label);
      b.title = o.label;
      b.style.transform = `translate(${Math.round(o.at[0])}px, ${Math.round(o.at[1])}px)`;
    }
  }

  private place(at: [number, number], end: [number, number], maxX: number): void {
    const vh = window.innerHeight;
    // Beside the place, toward the question: up and to the right, kept on screen
    // and clear of the place itself (else to its left).
    const half = MAG / 2;
    let x = at[0] + 150, y = at[1] - 120;
    if (x + half > maxX - 24) x = at[0] - 150;
    x = Math.max(half + 12, Math.min(maxX - half - 24, x));
    y = Math.max(half + 64, Math.min(vh - half - 70, y));
    if (Math.abs(x - at[0]) < half + 18 && Math.abs(y - at[1]) < half + 18) y = at[1] + (at[1] > vh / 2 ? -1 : 1) * (half + 40);
    this.mag.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(y - half)}px)`;
    // One fine line: place → magnifier → question. The bend hides under the magnifier.
    this.path.setAttribute('d', `M${at[0].toFixed(1)},${at[1].toFixed(1)} L${x.toFixed(1)},${y.toFixed(1)} L${end[0].toFixed(1)},${end[1].toFixed(1)}`);
    this.ring.setAttribute('cx', at[0].toFixed(1));
    this.ring.setAttribute('cy', at[1].toFixed(1));
    this.tip.setAttribute('cx', end[0].toFixed(1));
    this.tip.setAttribute('cy', end[1].toFixed(1));
  }

  private magnify(src: HTMLCanvasElement, at: [number, number]): void {
    const rc = src.getBoundingClientRect();
    const sx = src.width / rc.width, sy = src.height / rc.height;
    const dpr = window.devicePixelRatio || 1;
    const c = this.magCanvas;
    const size = Math.round(MAG * dpr);
    if (c.width !== size) c.width = c.height = size;
    const span = MAG / ZOOM; // css px of cloth shown
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false; // threads stay crisp
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(src, (at[0] - rc.left - span / 2) * sx, (at[1] - rc.top - span / 2) * sy, span * sx, span * sy, 0, 0, size, size);
  }
}
