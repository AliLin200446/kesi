/**
 * Panels recede: an element fades out when the pointer has been away from it
 * for a moment, and comes back as the pointer nears (within `near` px of its
 * box). It stays while it holds keyboard focus. On touch-only screens there
 * is no hover, so nothing recedes. The fade itself is CSS (.receded).
 */
export interface RecedeOptions {
  near?: number; // px around the element that count as "near"
  delay?: number; // ms away before it fades
  onChange?: () => void; // after an element recedes or returns (e.g. to update inert)
}

export class Recede {
  private items: { el: () => HTMLElement | null; timer: number }[] = [];
  private enabled = window.matchMedia('(hover: hover)').matches;
  private near: number;
  private delay: number;
  private onChange?: () => void;
  private last: { x: number; y: number } | null = null;

  constructor(opts: RecedeOptions = {}) {
    this.near = opts.near ?? 90;
    this.delay = opts.delay ?? 1800;
    this.onChange = opts.onChange;
    // The pointer left the window: it is near nothing.
    document.documentElement.addEventListener('pointerleave', () => {
      this.last = null;
      this.update();
    });
    // Keyboard users: Tab brings every panel back (receded panels are inert).
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') this.reveal();
    }, { capture: true });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      this.last = { x: e.clientX, y: e.clientY };
      this.update();
    }, { passive: true });
  }

  /** `el` may change (e.g. a panel created later): it is looked up each time. */
  add(el: () => HTMLElement | null): void {
    this.items.push({ el, timer: 0 });
  }

  /** Show everything now, then let it recede as usual (e.g. on entering a stage). */
  reveal(): void {
    for (const it of this.items) this.show(it);
    if (this.enabled) for (const it of this.items) this.scheduleHide(it);
  }

  private show(it: Recede['items'][number]): void {
    clearTimeout(it.timer);
    it.timer = 0;
    const el = it.el();
    if (el?.classList.contains('receded')) {
      el.classList.remove('receded');
      this.onChange?.();
    }
  }

  private scheduleHide(it: Recede['items'][number]): void {
    if (it.timer) return;
    it.timer = window.setTimeout(() => {
      it.timer = 0;
      const el = it.el();
      if (!el || el.contains(document.activeElement)) return;
      if (this.isNear(el)) return;
      el.classList.add('receded');
      this.onChange?.();
    }, this.delay);
  }

  private isNear(el: HTMLElement): boolean {
    if (!this.last) return false;
    const r = el.getBoundingClientRect();
    const n = this.near;
    return this.last.x > r.left - n && this.last.x < r.right + n && this.last.y > r.top - n && this.last.y < r.bottom + n;
  }

  private update(): void {
    if (!this.enabled) return;
    for (const it of this.items) {
      const el = it.el();
      if (!el) continue;
      if (this.isNear(el)) this.show(it);
      else this.scheduleHide(it);
    }
  }
}
