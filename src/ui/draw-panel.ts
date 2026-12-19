/**
 * 画 panel: tools, brush size, the 12 shuttles (palette), the expert thread
 * rack, demo / blank / image buttons, undo / redo. Plain DOM.
 */
import { DEFAULT_THREADS, threadRack } from '../weave/drawing';
import { MAX_PALETTE_SIZE } from '../weave/craft-constants';

export type Tool = 'brush' | 'fill' | 'eraser' | 'eyedropper';

export interface DrawUI {
  tool: Tool;
  brush: number; // 1..5: brush radius is brush - 1 cells (1 = one cell)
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

const TOOLS: { id: Tool; zh: string; en: string; key: string }[] = [
  { id: 'brush', zh: '笔', en: 'brush', key: 'B' },
  { id: 'fill', zh: '填', en: 'fill', key: 'F' },
  { id: 'eraser', zh: '擦', en: 'eraser', key: 'E' },
  { id: 'eyedropper', zh: '吸', en: 'pick', key: 'I' },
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

  constructor(
    host: HTMLElement,
    private ui: DrawUI,
    private hooks: DrawPanelHooks,
  ) {
    this.el = document.createElement('section');
    this.el.className = 'panel draw';
    this.el.innerHTML = `
      <p class="hint"><span class="zh">画下图样，织机只认色线。</span><span class="en">Draw the pattern. The loom only knows coloured threads.</span></p>
      <div class="row tools"></div>
      <div class="row size"><span class="lbl" title="1 = one cell; n = a disc of radius n−1 cells">笔径 radius</span><input type="range" min="1" max="5" step="1"><output></output></div>
      <div class="lbl">梭 shuttles</div>
      <div class="swatches"></div>
      <details class="rack-wrap"><summary>专家 · 线架 thread rack (≤ ${MAX_PALETTE_SIZE})</summary><div class="rack"></div></details>
      <div class="row actions">
        <button data-a="undo" title="⌘Z">↶ 撤销</button><button data-a="redo" title="⇧⌘Z">↷ 重做</button>
      </div>
      <div class="row actions">
        <button data-a="demo">云纹示范 demo</button><button data-a="blank">空白 blank</button><button data-a="image">导入图片 image…</button>
      </div>`;
    host.appendChild(this.el);

    const tools = this.el.querySelector('.tools')!;
    for (const t of TOOLS) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="zh">${t.zh}</span><span class="en">${t.en}</span>`;
      b.title = `${t.en} (${t.key})`;
      b.onclick = () => this.setTool(t.id);
      tools.appendChild(b);
      this.toolBtns.set(t.id, b);
    }
    const range = this.el.querySelector<HTMLInputElement>('.size input')!;
    this.sizeOut = this.el.querySelector('.size output')!;
    range.value = String(ui.brush);
    range.oninput = () => {
      ui.brush = +range.value;
      this.sync();
    };
    this.swatches = this.el.querySelector('.swatches')!;
    this.rack = this.el.querySelector('.rack')!;
    threadRack().forEach((c) => {
      const b = document.createElement('button');
      b.className = 'thread';
      b.style.background = `rgb(${c[0]},${c[1]},${c[2]})`;
      b.title = `add rgb(${c.join(', ')})`;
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
      b.style.background = rgb(p, i);
      const name = DEFAULT_THREADS[i] && p.slice(i * 3, i * 3 + 3).join() === hexBytes(DEFAULT_THREADS[i].hex) ? `${DEFAULT_THREADS[i].zh} ${DEFAULT_THREADS[i].en}` : '';
      b.title = `#${i} ${name}`.trim() + (i === 0 ? ' — ground; the eraser paints this' : '');
      b.onclick = () => {
        this.ui.color = i;
        if (this.ui.tool === 'eraser' || this.ui.tool === 'eyedropper') this.ui.tool = 'brush';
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
    [...this.swatches.children].forEach((c, i) => c.classList.toggle('on', i === this.ui.color));
  }
}

function hexBytes(h: string): string {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join();
}
