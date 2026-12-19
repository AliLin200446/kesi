/**
 * 技 panel: the 九宫格 of techniques with 2D previews made by the real rules
 * (weave/preview.ts), the global 留缝 / 搭梭 switch and the per-boundary
 * override. Which cards apply depends on the selection: region techniques
 * (掼, 结, 包心戗) need a region, boundary techniques the others.
 */
import type { GridTechnique, QiangSub } from '../contracts';
import type { Selection } from '../interact/pick';
import { MUSHU_PITCH_DEFAULT } from '../weave/craft-constants';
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
  /** 戗带宽 / 齿长 of the selected boundary's 戗 (SPEC §5.2). */
  onQiangParams(bandWidth: number, tooth: number): void;
  /** 掼 level count (2–5): resets the level colours to the defaults. */
  onGuanLevels(n: number): void;
  /** Thread for 掼 level k (0 = outermost). */
  onGuanColor(level: number, color: number): void;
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
  /** The selected boundary's 戗, if any. */
  qiang: { sub: string; bandWidth: number; tooth: number } | null;
  /** The selected region's 掼 colours (outside → inside), if any. */
  guan: number[] | null;
  /** The selected boundary has no vertical edge: 戗 teeth (along the weft) cannot leave it. */
  horizontalOnly: boolean;
}

const QIANG_HELP: Record<string, string> = {
  changduan: '长齿 = 带宽 ÷ 2，短齿 = 齿长 · long = band ÷ 2, short = tooth',
  mushu: `每 ${MUSHU_PITCH_DEFAULT} 行一齿，齿长相等；带宽不用 · a tooth every ${MUSHU_PITCH_DEFAULT} rows; band unused`,
  fengwei: '笔触长 2×齿长 到 2.5×带宽 · strokes 2×tooth to 2.5×band long',
};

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
  private qRow!: HTMLElement;
  private gRow!: HTMLElement;
  private armed = 0;
  private lastSel = '';

  constructor(host: HTMLElement, private hooks: GridHooks) {
    this.el = document.createElement('section');
    this.el.className = 'panel tech';
    this.el.innerHTML = `
      <p class="hint"><span class="zh">点一块色区或一条边界，再选技法。</span><span class="en">Pick a colour region or a boundary, then a technique.</span></p>
      <div class="sel"></div>
      <div class="grid9"></div>
      <div class="row seg outline-width"><span class="lbl">勾宽 outline</span><button data-w="1">1 经</button><button data-w="2">2 经</button></div>
      <div class="params qiang-params">
        <div class="row"><span class="lbl">戗带宽 band</span><input type="range" min="2" max="24" step="1" data-p="band"><output data-o="band"></output></div>
        <div class="row"><span class="lbl">齿长 tooth</span><input type="range" min="1" max="8" step="1" data-p="tooth"><output data-o="tooth"></output></div>
        <p class="note qhelp"></p>
      </div>
      <div class="params guan-params">
        <div class="row seg levels"><span class="lbl">掼 级数 levels</span><button data-n="2">2</button><button data-n="3">3</button><button data-n="4">4</button><button data-n="5">5</button></div>
        <div class="row"><span class="lbl">每级色线 threads, outside → inside（点一级，再点下面的色线）</span></div>
        <div class="row guan-chips"></div>
        <div class="row guan-pal"></div>
      </div>
      <div class="lbl">边界 edges</div>
      <div class="row seg edge-default"><button data-k="slit">留缝 slit</button><button data-k="join">搭梭 join</button></div>
      <div class="row seg edge-override"><span class="lbl">此边界 this boundary</span><button data-k="default">随全局</button><button data-k="slit">留缝</button><button data-k="join">搭梭</button></div>
      <p class="note">预览与织面用同一套规则生成；标「示意」的技法（结、包心戗、虚实戗、合花戗）在投稿保底线之后实现，预览为平缂。<br><span class="en">Previews run the same rules as the cloth. Cards marked 示意 (结 and three 戗) come after the MVP; their previews are flat.</span></p>`;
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
    this.qRow = this.el.querySelector('.qiang-params')!;
    const band = this.qRow.querySelector<HTMLInputElement>('[data-p=band]')!;
    const tooth = this.qRow.querySelector<HTMLInputElement>('[data-p=tooth]')!;
    const send = () => hooks.onQiangParams(+band.value, +tooth.value);
    band.onchange = send;
    tooth.onchange = send;
    band.oninput = tooth.oninput = () => {
      this.qRow.querySelector('[data-o=band]')!.textContent = band.value;
      this.qRow.querySelector('[data-o=tooth]')!.textContent = tooth.value;
    };
    this.gRow = this.el.querySelector('.guan-params')!;
    this.gRow.querySelectorAll<HTMLButtonElement>('.levels button').forEach((b) => (b.onclick = () => hooks.onGuanLevels(+b.dataset.n!)));
    this.overrideRow = this.el.querySelector('.edge-override')!;
    this.overrideRow.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      this.overrideBtns.push(b);
      b.onclick = () => hooks.onEdgeOverride(b.dataset.k as 'default' | 'slit' | 'join');
    });
  }

  update(v: GridView): void {
    const s = v.selection;
    const selKey = s ? `${s.kind}:${s.id}` : '';
    if (selKey !== this.lastSel) {
      this.armed = 0;
      this.lastSel = selKey;
    }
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
      const noTeeth = v.horizontalOnly && def.tech.kind === 'qiang';
      const applicable = !!s && s.kind === def.target && !noTeeth;
      el.disabled = !applicable;
      el.classList.toggle('on', v.active.has(def.key));
      el.title = applicable ? '' : noTeeth ? '这条边界是水平的：戗齿沿纬向，无处出齿 · horizontal boundary: 戗 teeth run along the weft and cannot leave it' : def.target === 'region' ? '选择一块色区 · select a region' : '选择一条边界 · select a boundary';
    }
    this.widthRow.style.display = v.outlineWidth ? '' : 'none';
    this.qRow.style.display = v.qiang && QIANG_HELP[v.qiang.sub] ? '' : 'none';
    if (v.qiang) {
      for (const [k, val] of [['band', v.qiang.bandWidth], ['tooth', v.qiang.tooth]] as const) {
        this.qRow.querySelector<HTMLInputElement>(`[data-p=${k}]`)!.value = String(val);
        this.qRow.querySelector(`[data-o=${k}]`)!.textContent = String(val);
      }
      this.qRow.querySelector('.qhelp')!.textContent = QIANG_HELP[v.qiang.sub] ?? '';
    }
    this.gRow.style.display = v.guan ? '' : 'none';
    if (v.guan) {
      const g = v.guan;
      this.armed = Math.min(this.armed, g.length - 1);
      this.gRow.querySelectorAll<HTMLButtonElement>('.levels button').forEach((b) => b.classList.toggle('on', +b.dataset.n! === g.length));
      const rgb = (c: number) => `rgb(${v.palette[c * 3]},${v.palette[c * 3 + 1]},${v.palette[c * 3 + 2]})`;
      const chips = this.gRow.querySelector('.guan-chips')!;
      chips.innerHTML = '';
      g.forEach((c, k) => {
        const b = document.createElement('button');
        b.className = 'sw' + (k === this.armed ? ' on' : '');
        b.style.background = rgb(c);
        b.title = `level ${k + 1}`;
        b.onclick = () => {
          this.armed = k;
          this.update(v);
        };
        chips.appendChild(b);
      });
      const pal = this.gRow.querySelector('.guan-pal')!;
      pal.innerHTML = '';
      for (let c = 0; c < v.palette.length / 3; c++) {
        const b = document.createElement('button');
        b.className = 'sw mini';
        b.style.background = rgb(c);
        b.onclick = () => this.hooks.onGuanColor(this.armed, c);
        pal.appendChild(b);
      }
    }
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
