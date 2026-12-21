/**
 * Weaving data card (SPEC §5.4 / §9.2): deterministic counts only. No hand
 * time, no length or density conversions (SPEC §2, C10). Shuttles and
 * colours are counted apart (C7: one shuttle per shuttle run). Only what a
 * visitor can read (UX brief, copy pass): colours, shuttles, slits, tails and
 * the techniques used; warps, rows, picks, segments and the like stay in the
 * `?debug=1` stats.
 */
import { WOVEN_QIANG, type DrawingBuild } from '../weave/assemble';
import type { Assignments, QiangSub } from '../contracts';

export interface CardRow { en: string; value: string }

const QIANG_TERM: Record<QiangSub, string> = {
  changduan: '长短戗 changduan', mushu: '木梳戗 mushu', fengwei: '凤尾戗 fengwei', baoxin: '包心戗 baoxin', xushi: '虚实戗 xushi', hehua: '合花戗 hehua',
};

export interface CardInput {
  build: DrawingBuild;
  assignments: Assignments;
  runs: number;
  slitMinRun: number;
}

export function dataCardRows({ build: b, runs }: CardInput): CardRow[] {
  const c = b.counts;
  const n = (x: number) => x.toLocaleString('en-US');
  return [
    { en: 'Colours', value: n(c.colours) },
    { en: 'Shuttles', value: n(runs) },
    { en: 'Slits', value: n(c.slits) },
    { en: 'Thread tails', value: n(runs * 2) },
  ];
}

/** Techniques actually woven, and those recorded but not woven yet (listed apart, never as woven). */
export function dataCardTechniques({ build: b, assignments: a }: CardInput): { woven: string[]; pending: string[] } {
  const c = b.counts;
  const woven = ['平缂 pingke'];
  if (c.outlineCells) woven.push('勾 gōu');
  if (c.qiangCells) {
    const subs = new Set<QiangSub>();
    // Only subtypes the build actually wove: on a live boundary that got teeth.
    a.boundaries.forEach((list, id) => {
      if (!b.regions.boundaries[id] || c.qiangNoTeeth.includes(id)) return;
      for (const t of list) if (t.kind === 'qiang' && WOVEN_QIANG.has(t.sub)) subs.add(t.sub);
    });
    woven.push(...([...subs].map((x) => `${QIANG_TERM[x]} qiang`)));
    if (!subs.size) woven.push('戗 qiang');
  }
  if (c.guanCells) woven.push('掼 guàn');
  if (c.joins) woven.push('搭梭 dasuo');
  const pending: string[] = [];
  if (b.pending.regions.length) pending.push(`${b.pending.regions.length} region technique(s)`);
  if (b.pending.boundaries.length) pending.push(`${b.pending.boundaries.length} boundary technique(s)`);
  return { woven, pending };
}

/** Draw the card on a 2D canvas (1600 × 1000 css px at `scale`). */
export function drawDataCard(ctx: CanvasRenderingContext2D, inp: CardInput, scale = 1): void {
  const W = 1600, H = 1000;
  const s = inp.build.state;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, W, H);
  const serif = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", serif';
  const latin = '"Cormorant Garamond", "Noto Serif SC", serif';
  ctx.fillStyle = '#1d1b18';
  ctx.font = `500 56px ${serif}`;
  ctx.fillText('缂丝', 80, 124);
  const kw = ctx.measureText('缂丝').width;
  ctx.font = `italic 40px ${latin}`;
  ctx.fillText('kesi', 80 + kw + 18, 122);
  ctx.font = `26px ${latin}`;
  ctx.fillStyle = '#6b655c';
  ctx.fillText('Weaving record', 80, 166);

  // The woven colours, one pixel per cell (from the Weave State, top row first).
  const th = 520, tw = Math.round((th * s.warps) / (s.rows * s.cellAspect));
  const tmp = new OffscreenCanvas(s.warps, s.rows);
  const tctx = tmp.getContext('2d')!;
  const img = tctx.createImageData(s.warps, s.rows);
  for (let r = 0; r < s.rows; r++)
    for (let w = 0; w < s.warps; w++) {
      const ci = s.color[r * s.warps + w], o = ((s.rows - 1 - r) * s.warps + w) * 4;
      img.data.set([s.palette[ci * 3], s.palette[ci * 3 + 1], s.palette[ci * 3 + 2], 255], o);
    }
  tctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const tx = 80, ty = 230, twc = Math.min(tw, 620);
  const thc = Math.round((twc * th) / tw);
  ctx.drawImage(tmp, tx, ty, twc, thc);
  ctx.strokeStyle = '#1d1b18';
  ctx.lineWidth = 1;
  ctx.strokeRect(tx - 0.5, ty - 0.5, twc + 1, thc + 1);
  // Palette swatches under the draft.
  const used = new Set<number>(s.color);
  const perRow = Math.max(1, Math.floor((twc + 8) / 34));
  [...used].sort((x, y) => x - y).forEach((ci, k) => {
    ctx.fillStyle = `rgb(${s.palette[ci * 3]},${s.palette[ci * 3 + 1]},${s.palette[ci * 3 + 2]})`;
    ctx.fillRect(tx + (k % perRow) * 34, ty + thc + 24 + Math.floor(k / perRow) * 34, 26, 26);
  });

  // Counts.
  const cx = 780;
  let y = 280;
  for (const row of dataCardRows(inp)) {
    ctx.fillStyle = '#1d1b18';
    ctx.font = `34px ${latin}`;
    ctx.fillText(row.en, cx, y);
    ctx.font = `500 40px ${latin}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, W - 80, y);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(29,27,24,0.15)';
    ctx.beginPath();
    ctx.moveTo(cx, y + 20);
    ctx.lineTo(W - 80, y + 20);
    ctx.stroke();
    y += 78;
  }
  y += 40;
  ctx.font = `34px ${latin}`;
  ctx.fillStyle = '#1d1b18';
  ctx.fillText('Techniques', cx, y);
  ctx.font = `28px ${serif}`;
  y += 50;
  for (const t of dataCardTechniques(inp).woven) {
    y = wrapText(ctx, t, cx, y, W - 80 - cx, 36) + 42;
  }
  ctx.font = `20px ${latin}`;
  ctx.fillStyle = '#6b655c';
  ctx.fillText('Counted from the weaving rules.', 80, H - 60);
  ctx.restore();
}

/** Fill text broken at spaces (or characters) to fit `maxW`; returns the last baseline. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): number {
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lh;
      line = ch.trim() ? ch : '';
    } else line += ch;
  }
  if (line) ctx.fillText(line, x, y);
  return y;
}
