/**
 * Panels recede: after `delay` ms without any input they fade out, and any
 * input (pointer, touch, wheel, key) brings them back. A panel stays while
 * the pointer rests on or near it, while it holds keyboard focus, and while
 * `hold` says so (② is asking a question). On touch-only screens nothing
 * recedes. In `quiet` moments (the finished screen: only the cloth and its
 * record) a panel shows only while the pointer, or a tap, is on or near it;
 * this holds on touch screens too. The fade itself is CSS (.receded).
 */
export interface RecedeOptions {
  near?: number; // px around the element that count as "near"
  delay?: number; // ms without input before it fades
  hold?: () => boolean; // true: nothing recedes now
  quiet?: () => boolean; // true: only what is near the pointer shows
  onChange?: () => void; // after an element recedes or returns (e.g. to update inert)
}

export class Recede {
  private items: (() => HTMLElement | null)[] = [];
  private enabled = window.matchMedia('(hover: hover)').matches;
  private near: number;
  private delay: number;
  private timer = 0;
  private last: { x: number; y: number } | null = null;

  constructor(private opts: RecedeOptions = {}) {
    this.near = opts.near ?? 90;
    this.delay = opts.delay ?? 20_000;
    // The pointer left the window: it is near nothing.
    document.documentElement.addEventListener('pointerleave', () => (this.last = null));
    window.addEventListener('pointermove', (e) => {
      this.last = { x: e.clientX, y: e.clientY };
      this.reveal();
    }, { passive: true, capture: true });
    // Capture: Tab must find the panels back (receded panels are inert).
    window.addEventListener('pointerdown', (e) => {
      this.last = { x: e.clientX, y: e.clientY };
      this.reveal();
    }, { passive: true, capture: true });
    window.addEventListener('wheel', () => this.reveal(), { passive: true, capture: true });
    window.addEventListener('keydown', (e) => this.reveal(e.key === 'Tab'), { capture: true });
  }

  /** `el` may change (e.g. a panel created later): it is looked up each time. */
  add(el: () => HTMLElement | null): void {
    this.items.push(el);
  }

  /** Show everything now, and start waiting again; `all`: even in a quiet moment (Tab is looking for them). */
  reveal(all = false): void {
    const quiet = !all && !!this.opts.quiet?.();
    let changed = false;
    for (const it of this.items) {
      const el = it();
      if (!el) continue;
      const away = quiet && !this.isNear(el) && !this.keyboardIn(el);
      if (el.classList.contains('receded') === away) continue;
      el.classList.toggle('receded', away);
      changed = true;
    }
    if (changed) this.opts.onChange?.();
    if (!this.enabled) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), this.delay);
  }

  private hide(): void {
    // Something keeps a panel up for now: look again later.
    this.timer = window.setTimeout(() => this.hide(), this.delay);
    if (this.opts.hold?.()) return;
    let changed = false;
    for (const it of this.items) {
      const el = it();
      if (!el || el.classList.contains('receded') || this.keyboardIn(el) || this.isNear(el)) continue;
      el.classList.add('receded');
      changed = true;
    }
    if (changed) this.opts.onChange?.();
  }

  /** Focus put there with the keyboard (a clicked button keeps focus too, and must not hold the panel). */
  private keyboardIn(el: HTMLElement): boolean {
    const a = document.activeElement;
    return !!a && el.contains(a) && a.matches(':focus-visible');
  }

  private isNear(el: HTMLElement): boolean {
    if (!this.last) return false;
    const r = el.getBoundingClientRect();
    const n = this.near;
    return this.last.x > r.left - n && this.last.x < r.right + n && this.last.y > r.top - n && this.last.y < r.bottom + n;
  }
}
