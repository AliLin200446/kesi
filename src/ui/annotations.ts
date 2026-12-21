/**
 * Weave annotations (SPEC §5.3): when a technique happens, a thin leader
 * line and a few bilingual words at the cell where it happens. Restrained:
 * at most 3 at a time, one per kind, each fades after a moment; at high speed the
 * frequent run-start / run-end notes are skipped; a jump of the progress
 * slider shows only what happens at the step landed on.
 */
import type { WeaveEvent } from '../contracts';
import { ANNOTATION_PRIORITY, annotationText } from './annotation-text';

const MAX_VISIBLE = 3;
const LIFE = 2.0;       // seconds
const FADE_IN = 0.2, FADE_OUT = 0.6;

interface Live { e: WeaveEvent; born: number; el: HTMLDivElement; line: SVGLineElement }

/** First index with events[i].step > step (events sorted by step). */
function upper(ev: WeaveEvent[], step: number): number {
  let lo = 0, hi = ev.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ev[m].step <= step) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** Events to announce when the weaving moves from step `from` to `to` (pure, for tests). */
export function pickAnnotations(ev: WeaveEvent[], from: number, to: number, stepsPerSec: number, max = 2): WeaveEvent[] {
  if (to <= from) return [];
  const jump = to - from > Math.max(30, stepsPerSec * 0.5);
  const a = upper(ev, jump ? to - 1 : from), b = upper(ev, to);
  const quiet = stepsPerSec > 150;
  const cand = ev.slice(a, b).filter((e) => {
    if (!(e.kind in ANNOTATION_PRIORITY)) return false;
    if (quiet && (e.kind === 'run-start' || e.kind === 'run-end')) return false;
    return true;
  });
  cand.sort((x, y) => (ANNOTATION_PRIORITY[y.kind] ?? 0) - (ANNOTATION_PRIORITY[x.kind] ?? 0) || x.step - y.step || x.warp - y.warp);
  const out: WeaveEvent[] = [];
  for (const e of cand) if (out.length < max && !out.some((o) => o.kind === e.kind)) out.push(e);
  return out;
}

/** Css px of an event's place; `gap` for kinds whose warp is a gap index (join, slit-long). */
export type Project = (warp: number, row: number, gap: boolean) => [number, number] | null;

export class AnnotationLayer {
  private root: HTMLDivElement;
  private svg: SVGSVGElement;
  private live: Live[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'annotations';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.root.appendChild(this.svg);
    parent.appendChild(this.root);
  }

  get active(): boolean {
    return this.live.length > 0;
  }

  announce(events: WeaveEvent[], now: number): void {
    for (const e of events) {
      // One label per kind: a new event of a kind already shown is skipped.
      if (this.live.some((l) => l.e.kind === e.kind)) continue;
      const t = annotationText(e);
      if (!t) continue;
      while (this.live.length >= MAX_VISIBLE) this.remove(this.live[0]);
      const el = document.createElement('div');
      el.className = 'anno';
      if (t.term) {
        const z = document.createElement('span');
        z.className = 'term';
        z.lang = 'zh';
        z.textContent = t.term;
        el.append(z, ' ');
      }
      el.append(t.en);
      this.root.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      this.svg.appendChild(line);
      this.live.push({ e, born: now, el, line });
    }
  }

  clear(): void {
    for (const l of [...this.live]) this.remove(l);
  }

  private remove(l: Live): void {
    l.el.remove();
    l.line.remove();
    this.live.splice(this.live.indexOf(l), 1);
  }

  /** Place and fade the labels; `project` gives css px of a cell centre, or null when off screen. */
  draw(now: number, project: Project): void {
    const W = this.root.clientWidth;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const l of [...this.live]) {
      const age = (now - l.born) / 1000;
      if (age > LIFE) {
        this.remove(l);
        continue;
      }
      const p = project(l.e.warp, l.e.row, l.e.kind === 'join' || l.e.kind === 'slit-long');
      const op = Math.min(age / FADE_IN, 1, (LIFE - age) / FADE_OUT);
      if (!p) {
        l.el.style.opacity = '0';
        l.line.style.opacity = '0';
        continue;
      }
      const right = p[0] < W - 260;
      const w = l.el.offsetWidth, h = l.el.offsetHeight;
      const lx = p[0] + (right ? 36 : -36);
      // Box above the leader's end; pushed up past any label already placed.
      let box = { x: right ? lx : lx - w, y: p[1] - 44 - h, w, h };
      for (let moved = true; moved; ) {
        moved = false;
        for (const q of placed)
          if (box.x < q.x + q.w && q.x < box.x + box.w && box.y < q.y + q.h + 4 && q.y < box.y + box.h + 4) {
            box = { ...box, y: q.y - box.h - 6 };
            moved = true;
          }
      }
      placed.push(box);
      const ly = box.y + box.h;
      l.el.style.opacity = l.line.style.opacity = String(op);
      l.el.style.transform = `translate(${box.x}px, ${box.y}px)`;
      l.line.setAttribute('x1', String(p[0]));
      l.line.setAttribute('y1', String(p[1]));
      l.line.setAttribute('x2', String(lx));
      l.line.setAttribute('y2', String(ly));
    }
  }
}
