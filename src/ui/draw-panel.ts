/**
 * 画 panel: the shuttles (palette), brush and fill, brush size, undo / redo;
 * under 更多 (more): the picker, the thread rack, demo / blank / image.
 * There is no eraser: in kesi nothing is rubbed out, a cell only takes
 * another thread, and the ground is a thread too (shuttle #0). Plain DOM.
 */
import { DEFAULT_THREADS, threadRack } from '../weave/drawing';
import { MAX_PALETTE_SIZE } from '../weave/craft-constants';

export type Tool = 'brush' | 'fill' | 'eyedropper';

export interface DrawUI {
  tool: Tool;
  brush: number; // brush diameter in warp pitches, BRUSH_MIN..BRUSH_MAX (1 = one cell)
  color: number;
}

export interface DrawPanelHooks {
  onTool(): void;
  onAddThread(rgb: Uint8Array): void;
  onDemo(): void;
  onBlank(): void;
  onImage(): void;
  onUndo(): void;
  onRedo(): void;
}

export const BRUSH_MIN = 1;
export const BRUSH_MAX = 40;
export const BRUSH_DEFAULT = 6;

// Icons: simple strokes drawn for this app (24 × 24, currentColor).
const svg = (d: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON: Record<Tool, string> = {
  // a round brush: handle, ferrule, tip
  brush: svg('<path d="M20 3 11.5 11.5"/><path d="M13.5 9.5l1 1"/><path d="M11.5 11.5c-2-.5-4 .5-4.6 2.6-.4 1.6-1.2 3.4-3.9 4.9 3.6 1.3 7.4.4 8.6-2.1.8-1.6.6-3.3-.1-5.4z"/>'),
  // a tipped pail with paint running off its lip
  fill: svg('<path d="M5 11 12 4l7 7-7 7z"/><path d="M5 11h14"/><path d="M19.5 13.5c1 1.4 1.5 2.4 1.5 3.1a1.5 1.5 0 0 1-3 0c0-.7.5-1.7 1.5-3.1z"/><path d="M9 7 6.5 4.5"/>'),
  // a dropper: bulb, collar, glass tube
  eyedropper: svg('<path d="M14.5 6.5l3 3"/><path d="M16 5a2.1 2.1 0 0 1 3 3l-1.5 1.5-3-3z"/><path d="M14.5 8 6 16.5 5 19l2.5-1L16 9.5"/>'),
};

export const TOOLS: { id: Tool; en: string; key: string; hint: string; touchHint?: string; more?: boolean }[] = [
  { id: 'brush', en: 'Brush', key: 'B', hint: 'Pick a thread and paint across the warps; [ ] for size', touchHint: 'Pick a thread and paint across the warps' },
  { id: 'fill', en: 'Fill', key: 'G', hint: 'Click to fill the highlighted area with this thread', touchHint: 'Tap an area to fill it with this thread' },
  { id: 'eyedropper', en: 'Picker', key: 'I', hint: 'Click to pick up the thread there', touchHint: 'Tap to pick up the thread there', more: true },
];

const rgb = (p: Uint8Array, i: number) => `rgb(${p[i * 3]},${p[i * 3 + 1]},${p[i * 3 + 2]})`;

export class DrawPanel {
  readonly el: HTMLElement;
  private swatches: HTMLElement;
  private rack: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private toolBtns = new Map<Tool, HTMLButtonElement>();
  private sizeOut!: HTMLElement;
  private sizeRange!: HTMLInputElement;

  constructor(
    host: HTMLElement,
    private ui: DrawUI,
    private hooks: DrawPanelHooks,
  ) {
    this.el = document.createElement('section');
    this.el.className = 'panel draw';
    this.el.innerHTML = `
      <div class="lbl">Threads</div>
      <div class="swatches"></div>
      <div class="row tools main-tools"></div>
      <div class="row size"><span class="lbl" title="Brush diameter in warp pitches (1 = one cell). [ ] or ⌥ + scroll">Size</span><input type="range" min="${BRUSH_MIN}" max="${BRUSH_MAX}" step="1"><output></output></div>
      <div class="row history">
        <button data-a="undo" title="Undo · ⌘Z" aria-label="Undo">↶</button><button data-a="redo" title="Redo · ⇧⌘Z" aria-label="Redo">↷</button>
      </div>
      <details class="more"><summary>More</summary>
        <div class="row tools more-tools"></div>
        <div class="lbl">Thread rack (up to ${MAX_PALETTE_SIZE})</div>
        <div class="rack"></div>
        <div class="row actions">
          <button data-a="demo">Sample cloud</button><button data-a="blank">Blank</button><button data-a="image">Image…</button>
        </div>
      </details>`;
    host.appendChild(this.el);

    const mainTools = this.el.querySelector('.main-tools')!, moreTools = this.el.querySelector('.more-tools')!;
    for (const t of TOOLS) {
      const tools = t.more ? moreTools : mainTools;
      const b = document.createElement('button');
      b.className = 'tool';
      b.innerHTML = `${ICON[t.id]}<span class="en">${t.en}</span>`;
      b.dataset.tip = `${t.en} · ${t.key}`;
      b.setAttribute('aria-label', `${t.en} (${t.key})`);
      b.onclick = () => this.setTool(t.id);
      tools.appendChild(b);
      this.toolBtns.set(t.id, b);
    }
    const range = (this.sizeRange = this.el.querySelector<HTMLInputElement>('.size input')!);
    this.sizeOut = this.el.querySelector('.size output')!;
    range.value = String(ui.brush);
    range.oninput = () => {
      ui.brush = +range.value;
      this.sync();
      hooks.onTool();
    };
    // Give the keyboard back ([ ] and B / G / I) once the slider is let go.
    range.onchange = () => range.blur();
    this.swatches = this.el.querySelector('.swatches')!;
    this.rack = this.el.querySelector('.rack')!;
    threadRack().forEach((c) => {
      const b = document.createElement('button');
      b.className = 'thread';
      b.style.background = `rgb(${c[0]},${c[1]},${c[2]})`;
      b.title = 'Add this thread';
      b.setAttribute('aria-label', 'Add this thread');
      b.onclick = () => hooks.onAddThread(c);
      this.rack.appendChild(b);
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
      const a = b.dataset.a!;
      if (a === 'undo') this.undoBtn = b;
      if (a === 'redo') this.redoBtn = b;
      const act: Record<string, () => void> = { undo: hooks.onUndo, redo: hooks.onRedo, demo: hooks.onDemo, blank: hooks.onBlank, image: hooks.onImage };
      b.onclick = () => act[a]?.();
    });
    this.sync();
  }

  /** Change the brush size by `d` (clamped); true when it changed. */
  nudgeBrush(d: number): boolean {
    const v = Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, this.ui.brush + d));
    if (v === this.ui.brush) return false;
    this.ui.brush = v;
    this.sync();
    this.hooks.onTool();
    return true;
  }

  /** Open 更多 (more). */
  showMore(): void {
    this.el.querySelector<HTMLDetailsElement>('details.more')!.open = true;
  }

  setTool(t: Tool): void {
    this.ui.tool = t;
    this.sync();
    this.hooks.onTool();
  }

  setPalette(p: Uint8Array): void {
    const n = p.length / 3;
    this.swatches.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.className = 'sw';
      const name = DEFAULT_THREADS[i] && p.slice(i * 3, i * 3 + 3).join() === hexBytes(DEFAULT_THREADS[i].hex) ? DEFAULT_THREADS[i].en : '';
      // The name stands under its thread (no hover needed); threads added from the rack or an image have none.
      const chip = document.createElement('i');
      chip.style.background = rgb(p, i);
      const cap = document.createElement('span');
      cap.textContent = name;
      b.append(chip, cap);
      b.setAttribute('aria-label', name || (i === 0 ? 'Ground thread' : `Thread ${i + 1}`));
      b.onclick = () => {
        this.ui.color = i;
        if (this.ui.tool === 'eyedropper') this.ui.tool = 'brush';
        this.sync();
        this.hooks.onTool();
      };
      this.swatches.appendChild(b);
    }
    this.rack.classList.toggle('full', n >= MAX_PALETTE_SIZE);
    this.sync();
  }

  setHistory(canUndo: boolean, canRedo: boolean): void {
    this.undoBtn.disabled = !canUndo;
    this.redoBtn.disabled = !canRedo;
  }

  sync(): void {
    for (const [id, b] of this.toolBtns) b.classList.toggle('on', id === this.ui.tool);
    this.sizeOut.textContent = String(this.ui.brush);
    this.sizeRange.value = String(this.ui.brush);
    [...this.swatches.children].forEach((c, i) => c.classList.toggle('on', i === this.ui.color));
  }
}

function hexBytes(h: string): string {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join();
}
