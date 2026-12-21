/**
 * ② 织法, guided: the right column of the cloth + leader line + choices
 * layout (the line, dots and magnifier are ui/guide-overlay.ts). One place
 * on the cloth is asked about at a time — a colour region ("This block") or
 * a boundary ("This boundary") — with large pictures of each choice woven
 * by the real rules (weave/guide.ts) on a sample. Clicking a picture weaves
 * that choice into the place on the cloth at once; the cloth, not the
 * sample, is the real result. Previous / Next move through the places; the
 * step bar's "Use the defaults and skip" skips it all. Fine-tuning sits
 * under Fine-tune.
 */
import { BOUNDARY_CHOICES, REGION_CHOICES, type ChoiceDef, type ChoiceKey, type CloudPreview, type Target } from '../weave/guide';
import { FLAG_JOIN_RIGHT, FLAG_SLIT_RIGHT } from '../weave/state';

export interface GuideHooks {
  onChoose(key: ChoiceKey): void;
  onStep(delta: -1 | 1): void;
  onUndo(): void;
  onDefaultEdge(kind: 'slit' | 'join'): void;
  onOutlineWidth(w: 1 | 2): void;
  onQiangParams(bandWidth: number, tooth: number): void;
  onGuanLevels(n: number): void;
  onGuanColor(level: number, color: number): void;
}

export interface GuideView {
  target: Target | null;
  /** Position among the guided places (-1: a place picked on the cloth outside the list). */
  index: number;
  total: number;
  current: ChoiceKey | null;
  /** The two thread colours at the place (boundary: both sides; region: neighbour, itself). */
  colors: [number, number];
  palette: Uint8Array;
  previews: Map<ChoiceKey, CloudPreview> | null;
  defaultEdge: 'slit' | 'join';
  outlineWidth: 1 | 2 | null;
  qiang: { bandWidth: number; tooth: number } | null;
  guan: number[] | null;
  canUndo: boolean;
  /** The boundary has no vertical edge: 戗 teeth (along the weft) cannot leave it. */
  horizontalOnly: boolean;
  /** 掼 has a boundary to step in from (false: the only region, or one with no neighbour). */
  guanOk: boolean;
}

const PX = 8; // preview pixels per warp (the canvas is scaled to the card by CSS)

export class TechniqueGuide {
  readonly el: HTMLElement;
  private q: HTMLElement;
  private sample: HTMLElement;
  private where: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private cardsEl: HTMLElement;
  private noteEl: HTMLElement;
  private count: HTMLElement;
  private prev: HTMLButtonElement;
  private next: HTMLButtonElement;
  private more: HTMLElement;
  private cards = new Map<ChoiceKey, HTMLButtonElement>();
  private drawn = new WeakSet<CloudPreview>();
  private kind: 'region' | 'boundary' | null = null;
  private armed = 0;
  private lastTarget = '';
  /** The current choice's note, shown again when the pointer leaves a card. */
  private curNote = '';

  constructor(host: HTMLElement, private hooks: GuideHooks) {
    this.el = document.createElement('section');
    this.el.id = 'guide';
    this.el.innerHTML = `
      <header aria-live="polite">
        <p class="where"></p>
        <h2 id="guide-q"></h2>
      </header>
      <div class="cards" role="group" aria-labelledby="guide-q"></div>
      <p class="sample"></p>
      <p class="note"></p>
      <div class="nav">
        <button class="prev">← Previous</button>
        <span class="count"></span>
        <button class="next">Next →</button>
        <button class="undo">Undo</button>
      </div>
      <details class="more"><summary>Fine-tune</summary>
        <div class="row seg outline-width"><span class="lbl">Outline width</span><button data-w="1">1 warp</button><button data-w="2">2 warps</button></div>
        <div class="qiang-params">
          <div class="row"><span class="lbl">Band</span><input type="range" min="2" max="24" step="1" data-p="band"><output data-o="band"></output></div>
          <div class="row"><span class="lbl">Tooth</span><input type="range" min="1" max="8" step="1" data-p="tooth"><output data-o="tooth"></output></div>
        </div>
        <div class="guan-params">
          <div class="row seg levels"><span class="lbl">Shades</span><button data-n="2">2</button><button data-n="3">3</button><button data-n="4">4</button><button data-n="5">5</button></div>
          <div class="row"><span class="lbl">Threads, outside → inside: pick a shade, then a thread</span></div>
          <div class="row guan-chips"></div>
          <div class="row guan-pal"></div>
        </div>
        <div class="row seg edge-default"><span class="lbl">Other boundaries</span><button data-k="slit"><span lang="zh">留缝</span> slit</button><button data-k="join"><span lang="zh">搭梭</span> dasuo</button></div>
      </details>`;
    host.appendChild(this.el);
    this.q = this.el.querySelector('h2')!;
    this.sample = this.el.querySelector('.sample')!;
    this.where = this.el.querySelector('.where')!;
    this.cardsEl = this.el.querySelector('.cards')!;
    this.noteEl = this.el.querySelector('.note')!;
    this.count = this.el.querySelector('.count')!;
    this.prev = this.el.querySelector('.prev')!;
    this.next = this.el.querySelector('.next')!;
    this.more = this.el.querySelector('.more')!;
    this.undoBtn = this.el.querySelector('.undo')!;
    this.undoBtn.onclick = () => hooks.onUndo();
    this.prev.onclick = () => hooks.onStep(-1);
    this.next.onclick = () => hooks.onStep(1);
    this.more.querySelectorAll<HTMLButtonElement>('.outline-width button').forEach((b) => (b.onclick = () => hooks.onOutlineWidth(+b.dataset.w! as 1 | 2)));
    this.more.querySelectorAll<HTMLButtonElement>('.edge-default button').forEach((b) => (b.onclick = () => hooks.onDefaultEdge(b.dataset.k as 'slit' | 'join')));
    this.more.querySelectorAll<HTMLButtonElement>('.levels button').forEach((b) => (b.onclick = () => hooks.onGuanLevels(+b.dataset.n!)));
    const band = this.more.querySelector<HTMLInputElement>('[data-p=band]')!;
    const tooth = this.more.querySelector<HTMLInputElement>('[data-p=tooth]')!;
    band.onchange = tooth.onchange = () => hooks.onQiangParams(+band.value, +tooth.value);
    band.oninput = tooth.oninput = () => {
      this.more.querySelector('[data-o=band]')!.textContent = band.value;
      this.more.querySelector('[data-o=tooth]')!.textContent = tooth.value;
    };
  }

  private buildCards(defs: ChoiceDef[]): void {
    this.cardsEl.innerHTML = '';
    this.cards.clear();
    this.cardsEl.dataset.n = String(defs.length);
    for (const d of defs) {
      const b = document.createElement('button');
      b.className = 'gcard';
      b.innerHTML = `<canvas></canvas><span class="cap"><span class="zh" lang="zh">${d.zh}</span><span class="roman">${d.roman}</span>${d.gloss && d.gloss !== d.roman ? `<span class="gloss">${d.gloss}</span>` : ''}</span>`;
      b.setAttribute('aria-label', `${d.zh} ${d.roman}${d.gloss ? `, ${d.gloss}` : ''}`);
      b.title = d.note;
      b.onclick = () => {
        // aria-disabled, not disabled: the card stays focusable so its reason can be read.
        if (b.getAttribute('aria-disabled') !== 'true') this.hooks.onChoose(d.key);
      };
      b.onmouseenter = b.onfocus = () => (this.noteEl.textContent = b.getAttribute('aria-disabled') === 'true' ? b.title : d.note);
      b.onmouseleave = b.onblur = () => (this.noteEl.textContent = this.curNote);
      this.cardsEl.appendChild(b);
      this.cards.set(d.key, b);
    }
    this.drawn = new WeakSet();
  }

  /** Where the leader line ends: the label of the place being asked about. */
  get labelEl(): HTMLElement {
    return this.where;
  }

  update(v: GuideView): void {
    const t = v.target;
    const kind = t?.kind ?? null;
    if (kind !== this.kind) {
      this.kind = kind;
      this.buildCards(kind === 'region' ? REGION_CHOICES : kind === 'boundary' ? BOUNDARY_CHOICES : []);
    }
    if (!t) {
      this.q.textContent = 'One colour only: there is nothing to choose.';
      this.where.textContent = '';
    } else if (t.kind === 'region') {
      this.q.textContent = 'How should this part be woven?';
    } else {
      this.q.innerHTML = 'At this boundary: <span lang="zh">留缝</span> slit, or <span lang="zh">搭梭</span> dasuo?';
    }
    this.sample.hidden = !t;
    this.sample.textContent = t?.kind === 'boundary'
      ? 'Sample swatch: two colours, one straight boundary, woven by the same rules. Your own cloth shows the real result.'
      : 'Sample cloud, woven by the same rules. Your own cloth shows the real result.';
    if (t) {
      const pal = v.palette;
      const chip = (c: number) => `<i class="chip" style="background:rgb(${pal[c * 3]},${pal[c * 3 + 1]},${pal[c * 3 + 2]})"></i>`;
      this.where.innerHTML = t.kind === 'region'
        ? `This block ${chip(v.colors[1])}`
        : `This boundary ${chip(v.colors[0])}${chip(v.colors[1])}`;
    }
    const cur = v.current;
    for (const [key, b] of this.cards) {
      b.classList.toggle('on', key === cur);
      b.setAttribute('aria-pressed', String(key === cur));
      const qiang = key === 'changduan' || key === 'mushu' || key === 'fengwei';
      const why = v.horizontalOnly && qiang
        ? 'A horizontal boundary: qiang teeth run along the weft and cannot leave it.'
        : key === 'guan' && !v.guanOk
          ? 'No neighbouring colour for guàn to step in from.'
          : '';
      b.setAttribute('aria-disabled', String(!!why));
      b.classList.toggle('off', !!why);
      b.title = why || (REGION_CHOICES.concat(BOUNDARY_CHOICES).find((d) => d.key === key)?.note ?? '');
      const p = v.previews?.get(key);
      if (p && !this.drawn.has(p)) {
        drawCloud(b.querySelector('canvas')!, p);
        this.drawn.add(p);
      }
    }
    const curDef = REGION_CHOICES.concat(BOUNDARY_CHOICES).find((d) => d.key === cur);
    this.curNote = curDef ? curDef.note : '';
    this.noteEl.textContent = this.curNote;
    // A new place: bring its current choice into view (narrow screens scroll the row).
    const tk = t ? `${t.kind}:${t.id}` : '';
    if (tk !== this.lastTarget) {
      this.lastTarget = tk;
      const on = cur ? this.cards.get(cur) : undefined;
      if (on && this.cardsEl.scrollWidth > this.cardsEl.clientWidth) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    this.count.textContent = v.index >= 0 && v.total ? `${v.index + 1} / ${v.total}` : '';
    this.prev.disabled = v.index <= 0;
    this.next.disabled = v.index < 0 ? v.total === 0 : v.index >= v.total - 1;
    this.undoBtn.disabled = !v.canUndo;

    // 细调: only what the current choice has.
    const show = (sel: string, on: boolean) => ((this.more.querySelector(sel) as HTMLElement).style.display = on ? '' : 'none');
    show('.outline-width', !!v.outlineWidth);
    show('.qiang-params', !!v.qiang);
    show('.guan-params', !!v.guan);
    this.more.querySelectorAll<HTMLButtonElement>('.outline-width button').forEach((b) => b.classList.toggle('on', +b.dataset.w! === v.outlineWidth));
    this.more.querySelectorAll<HTMLButtonElement>('.edge-default button').forEach((b) => b.classList.toggle('on', b.dataset.k === v.defaultEdge));
    if (v.qiang) {
      for (const [k, val] of [['band', v.qiang.bandWidth], ['tooth', v.qiang.tooth]] as const) {
        this.more.querySelector<HTMLInputElement>(`[data-p=${k}]`)!.value = String(val);
        this.more.querySelector(`[data-o=${k}]`)!.textContent = String(val);
      }
    }
    if (v.guan) this.drawGuan(v.guan, v.palette);
  }

  private drawGuan(g: number[], pal: Uint8Array): void {
    this.armed = Math.min(this.armed, g.length - 1);
    this.more.querySelectorAll<HTMLButtonElement>('.levels button').forEach((b) => b.classList.toggle('on', +b.dataset.n! === g.length));
    const rgb = (c: number) => `rgb(${pal[c * 3]},${pal[c * 3 + 1]},${pal[c * 3 + 2]})`;
    const chips = this.more.querySelector('.guan-chips')!;
    chips.innerHTML = '';
    g.forEach((c, k) => {
      const b = document.createElement('button');
      b.className = 'sw' + (k === this.armed ? ' on' : '');
      b.style.background = rgb(c);
      b.title = `Shade ${k + 1}`;
      b.onclick = () => {
        this.armed = k;
        this.drawGuan(g, pal);
      };
      chips.appendChild(b);
    });
    const pl = this.more.querySelector('.guan-pal')!;
    pl.innerHTML = '';
    for (let c = 0; c < pal.length / 3; c++) {
      const b = document.createElement('button');
      b.className = 'sw mini';
      b.style.background = rgb(c);
      b.onclick = () => this.hooks.onGuanColor(this.armed, c);
      pl.appendChild(b);
    }
  }
}

/** The woven sample, cell by cell from the build (WeaveState colour and flags): thread colours, open slits as light gaps, joins as stitches. */
function drawCloud(c: HTMLCanvasElement, p: CloudPreview): void {
  const [w0, r0, w1, r1] = p.crop;
  const cw = w1 - w0, ch = r1 - r0;
  const cellH = PX * p.cellAspect;
  c.width = cw * PX;
  c.height = Math.round(ch * cellH);
  const ctx = c.getContext('2d')!;
  const pal = p.palette;
  for (let r = r0; r < r1; r++) {
    const y = Math.round((r1 - 1 - r) * cellH); // row 0 is the bottom of the cloth
    const h = Math.round((r1 - r) * cellH) - y;
    for (let w = w0; w < w1; w++) {
      const k = p.color[r * p.warps + w] * 3;
      ctx.fillStyle = `rgb(${pal[k]},${pal[k + 1]},${pal[k + 2]})`;
      ctx.fillRect((w - w0) * PX, y, PX, h);
    }
  }
  // Open slits: the two colours turn back on neighbouring warps and leave a
  // gap the light comes through, drawn light. Joins: both colours wrap one warp, so the
  // gap is closed there (a short stitch of both colours across it).
  for (let r = r0; r < r1; r++) {
    const y = Math.round((r1 - 1 - r) * cellH), h = Math.round((r1 - r) * cellH) - y;
    for (let w = w0; w < w1 - 1; w++) {
      const i = r * p.warps + w;
      const x = (w - w0 + 1) * PX;
      if (p.flags[i] & FLAG_SLIT_RIGHT) {
        // An opening, not a line: light shows through (a dark line would read as 勾).
        ctx.fillStyle = 'rgba(252,249,242,0.96)';
        ctx.fillRect(x - 3, y, 6, h);
      } else if (p.flags[i] & FLAG_JOIN_RIGHT) {
        // The shared warp: each colour's weft crosses the gap and wraps it,
        // the left one in the upper half of the row, the right one below.
        const a = p.color[i] * 3, b = p.color[i + 1] * 3;
        const half = Math.max(1, Math.round(h / 2));
        ctx.fillStyle = `rgb(${pal[a]},${pal[a + 1]},${pal[a + 2]})`;
        ctx.fillRect(x - 3, y, PX, half);
        ctx.fillStyle = `rgb(${pal[b]},${pal[b + 1]},${pal[b + 2]})`;
        ctx.fillRect(x - PX + 3, y + half, PX, h - half);
      }
    }
  }
}
