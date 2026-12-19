/**
 * 技 panel: the 九宫格 of techniques with 2D previews made by the real rules
 * (weave/preview.ts), the global 留缝 / 搭梭 switch and the per-boundary
 * override. Which cards apply depends on the selection: region techniques
 * (掼, 结, 包心戗) need a region, boundary techniques the others.
 */
import type { GridTechnique, QiangSub } from '../contracts';
import type { Selection } from '../interact/pick';
import { previewTechnique } from '../weave/preview';

export type { Selection };

export interface CardDef {
  key: string;
  zh: string;
  en: string;
  tech: GridTechnique;
  target: 'region' | 'boundary';
}

const q = (sub: QiangSub): GridTechnique => ({ kind: 'qiang', sub });
/** Layout follows SPEC §5.2 (after reference V5's comparison chart). */
export const CARDS: CardDef[] = [
  { key: 'outline', zh: '勾', en: 'outline', tech: { kind: 'outline' }, target: 'boundary' },
  { key: 'guan', zh: '掼', en: 'guan · stepped shading', tech: { kind: 'guan' }, target: 'region' },
  { key: 'jie', zh: '结', en: 'jie · contour band', tech: { kind: 'jie' }, target: 'region' },
  { key: 'baoxin', zh: '包心戗', en: 'wrapped-core qiang', tech: q('baoxin'), target: 'region' },
  { key: 'fengwei', zh: '凤尾戗', en: 'phoenix-tail qiang', tech: q('fengwei'), target: 'boundary' },
  { key: 'hehua', zh: '合花戗', en: 'merging qiang', tech: q('hehua'), target: 'boundary' },
  { key: 'mushu', zh: '木梳戗', en: 'comb qiang', tech: q('mushu'), target: 'boundary' },
  { key: 'xushi', zh: '虚实戗', en: 'solid-void qiang', tech: q('xushi'), target: 'boundary' },
  { key: 'changduan', zh: '长短戗', en: 'long-short qiang', tech: q('changduan'), target: 'boundary' },
];

export interface GridHooks {
  /** Toggle a card on the current selection. */
  onCard(card: CardDef): void;
  onDefaultEdge(kind: 'slit' | 'join'): void;
  /** 'default' removes the override. */
  onEdgeOverride(kind: 'default' | 'slit' | 'join'): void;
  onClearSelection(): void;
  /** 勾宽 of the selected boundary's outline (SPEC §5.2: 1–2 warps). */
  onOutlineWidth(w: 1 | 2): void;
}

export interface GridView {
  selection: Selection;
  label: string;
  /** Two palette colours for the previews (a, b). */
  colors: [number, number];
  palette: Uint8Array;
  active: Set<string>;
  defaultEdge: 'slit' | 'join';
  override: 'default' | 'slit' | 'join';
  /** Width of the selected boundary's outline, or null when it has none. */
  outlineWidth: 1 | 2 | null;
}

const PX = 4; // preview pixels per warp

export class TechniqueGrid {
  readonly el: HTMLElement;
  private cards = new Map<string, { el: HTMLButtonElement; canvas: HTMLCanvasElement; def: CardDef }>();
  private sel: HTMLElement;
  private edgeBtns: HTMLButtonElement[] = [];
  private overrideRow: HTMLElement;
  private overrideBtns: HTMLButtonElement[] = [];
  private widthRow!: HTMLElement;
  private widthBtns: HTMLButtonElement[] = [];
  private lastPreviewKey = '';

  constructor(host: HTMLElement, private hooks: GridHooks) {
    this.el = document.createElement('section');
    this.el.className = 'panel tech';
    this.el.innerHTML = `
      <p class="hint"><span class="zh">点一块色区或一条边界，再选技法。</span><span class="en">Pick a colour region or a boundary, then a technique.</span></p>
      <div class="sel"></div>
      <div class="grid9"></div>
      <div class="row seg outline-width"><span class="lbl">勾宽 outline</span><button data-w="1">1 经</button><button data-w="2">2 经</button></div>
      <div class="lbl">边界 edges</div>
      <div class="row seg edge-default"><button data-k="slit">留缝 slit</button><button data-k="join">搭梭 join</button></div>
      <div class="row seg edge-override"><span class="lbl">此边界 this boundary</span><button data-k="default">随全局</button><button data-k="slit">留缝</button><button data-k="join">搭梭</button></div>
      <p class="note">勾 与 长短戗 的预览由真实规则生成；标「示意」的技法规则尚未实现，预览为平缂。<br><span class="en">Outline and long-short qiang previews run the real rules. Cards marked 示意 are placeholders: the rule is not implemented yet.</span></p>`;
    host.appendChild(this.el);
    this.sel = this.el.querySelector('.sel')!;
    const grid = this.el.querySelector('.grid9')!;
    for (const def of CARDS) {
      const b = document.createElement('button');
      b.className = 'card';
      const c = document.createElement('canvas');
      b.appendChild(c);
      const cap = document.createElement('span');
      cap.className = 'cap';
      cap.innerHTML = `<span class="zh">${def.zh}</span><span class="en">${def.en}</span>`;
      b.appendChild(cap);
      b.onclick = () => hooks.onCard(def);
      grid.appendChild(b);
      this.cards.set(def.key, { el: b, canvas: c, def });
    }
    this.el.querySelectorAll<HTMLButtonElement>('.edge-default button').forEach((b) => {
      this.edgeBtns.push(b);
      b.onclick = () => hooks.onDefaultEdge(b.dataset.k as 'slit' | 'join');
    });
    this.widthRow = this.el.querySelector('.outline-width')!;
    this.widthRow.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      this.widthBtns.push(b);
      b.onclick = () => hooks.onOutlineWidth(+b.dataset.w! as 1 | 2);
    });
    this.overrideRow = this.el.querySelector('.edge-override')!;
    this.overrideRow.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      this.overrideBtns.push(b);
      b.onclick = () => hooks.onEdgeOverride(b.dataset.k as 'default' | 'slit' | 'join');
    });
  }

  update(v: GridView): void {
    const s = v.selection;
    this.sel.innerHTML = s
      ? `<span>${v.label}</span><button class="x" title="Esc">×</button>`
      : '<span class="dim">未选择 nothing selected</span>';
    this.sel.querySelector<HTMLButtonElement>('.x')?.addEventListener('click', () => this.hooks.onClearSelection());

    const key = `${v.colors.join()}|${[...v.palette.subarray(0, 96)].join()}`;
    const redraw = key !== this.lastPreviewKey;
    this.lastPreviewKey = key;
    for (const { el, canvas, def } of this.cards.values()) {
      if (redraw) {
        const p = previewTechnique(def.tech, v.colors, v.palette);
        drawPreview(canvas, p.cells, p.warps, p.rows, p.cellAspect, p.palette);
        el.classList.toggle('placeholder', p.placeholder);
        el.dataset.badge = p.placeholder ? '示意' : '';
      }
      const applicable = !!s && s.kind === def.target;
      el.disabled = !applicable;
      el.classList.toggle('on', v.active.has(def.key));
      el.title = applicable ? '' : def.target === 'region' ? '选择一块色区 · select a region' : '选择一条边界 · select a boundary';
    }
    this.widthRow.style.display = v.outlineWidth ? '' : 'none';
    this.widthBtns.forEach((b) => b.classList.toggle('on', +b.dataset.w! === v.outlineWidth));
    this.edgeBtns.forEach((b) => b.classList.toggle('on', b.dataset.k === v.defaultEdge));
    this.overrideRow.style.display = s?.kind === 'boundary' ? '' : 'none';
    this.overrideBtns.forEach((b) => b.classList.toggle('on', b.dataset.k === v.override));
  }
}

function drawPreview(c: HTMLCanvasElement, cells: Uint8Array, warps: number, rows: number, aspect: number, pal: Uint8Array): void {
  const cellH = Math.round(PX * aspect);
  c.width = warps * PX;
  c.height = rows * cellH;
  const ctx = c.getContext('2d')!;
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) {
      const k = cells[r * warps + w] * 3;
      ctx.fillStyle = `rgb(${pal[k]},${pal[k + 1]},${pal[k + 2]})`;
      // row 0 is the bottom of the cloth
      ctx.fillRect(w * PX, (rows - 1 - r) * cellH, PX, cellH);
    }
  // Warps showing through, as on the main canvas.
  ctx.fillStyle = 'rgba(240,232,214,0.22)';
  for (let w = 0; w < warps; w++) ctx.fillRect(w * PX + PX / 2 - 0.5, 0, 1, c.height);
}
