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
const COARSE = typeof window !== 'undefined' && window.matchMedia('(any-pointer: coarse)').matches;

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
    this.syncDots(f, f.current?.at ?? null);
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

  private syncDots(f: OverlayFrame, ring: [number, number] | null): void {
    const want = new Set(f.others.map((o) => o.key));
    // Fingers need more room: each dot's touch target is 44 px (style.css).
    const at = spreadDots(f.others.map((o) => o.at), ring, COARSE ? 44 : 18);
    for (const [k, b] of this.dots) if (!want.has(k)) { b.remove(); this.dots.delete(k); }
    for (const [i, o] of f.others.entries()) {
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
      b.style.transform = `translate(${Math.round(at[i][0])}px, ${Math.round(at[i][1])}px)`;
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

/**
 * Dots that would sit on top of each other (a ring and its hole, say) are
 * nudged apart until every two are `gap` css px apart, and kept clear of the
 * current place's ring; each moves as little as it can, and the same input
 * always gives the same result. Exported for tests.
 */
export function spreadDots(pts: [number, number][], ring: [number, number] | null, gap = 18): [number, number][] {
  const p = pts.map((q) => [q[0], q[1]] as [number, number]);
  for (let it = 0; it < 24; it++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        let dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1];
        let d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        if (d < 1e-3) { dx = 1; dy = 0; d = 1; } // the same spot: side by side
        const push = (gap - d) / 2 + 0.01;
        p[i][0] -= (dx / d) * push; p[i][1] -= (dy / d) * push;
        p[j][0] += (dx / d) * push; p[j][1] += (dy / d) * push;
        moved = true;
      }
      if (ring) {
        let dx = p[i][0] - ring[0], dy = p[i][1] - ring[1];
        let d = Math.hypot(dx, dy);
        if (d < gap) {
          if (d < 1e-3) { dx = 1; dy = 0; d = 1; }
          p[i][0] = ring[0] + (dx / d) * (gap + 0.01);
          p[i][1] = ring[1] + (dy / d) * (gap + 0.01);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return p;
}
