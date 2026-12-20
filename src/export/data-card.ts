/**
 * Weaving data card (SPEC §5.4 / §9.2): deterministic counts only. No hand
 * time, no length or density conversions (SPEC §2, C10). Shuttles and
 * colours are counted apart (C7: one shuttle per shuttle run).
 */
import { WOVEN_QIANG, type DrawingBuild } from '../weave/assemble';
import type { Assignments, QiangSub } from '../contracts';

export interface CardRow { zh: string; en: string; value: string }

const QIANG_ZH: Record<QiangSub, string> = {
  changduan: '长短戗', mushu: '木梳戗', fengwei: '凤尾戗', baoxin: '包心戗', xushi: '虚实戗', hehua: '合花戗',
};

export interface CardInput {
  build: DrawingBuild;
  assignments: Assignments;
  runs: number;
  slitMinRun: number;
}

export function dataCardRows({ build: b, runs, slitMinRun }: CardInput): CardRow[] {
  const c = b.counts, s = b.state;
  const n = (x: number) => x.toLocaleString('en-US');
  return [
    { zh: '经线', en: 'warps', value: n(s.warps) },
    { zh: '设计行', en: 'design rows', value: n(s.rows) },
    { zh: '色数', en: 'colours', value: n(c.colours) },
    { zh: '梭子数', en: 'shuttles (one per run)', value: n(runs) },
    { zh: '引纬次数', en: 'picks (one-way passes)', value: n(c.picks) },
    { zh: '纬段', en: 'weft segments', value: n(c.segments) },
    { zh: '缝', en: slitMinRun > 1 ? `slits (≥ ${slitMinRun} rows)` : 'slits', value: n(c.slits) },
    { zh: '最长缝', en: 'longest slit, rows', value: n(c.longestSlit) },
    { zh: '搭梭', en: 'joins', value: n(c.joins) },
    { zh: '线头', en: 'thread tails (2 per run)', value: n(runs * 2) },
  ];
}

/** Techniques actually woven, and those recorded but not woven yet (listed apart, never as woven). */
export function dataCardTechniques({ build: b, assignments: a }: CardInput): { woven: string[]; pending: string[] } {
  const c = b.counts;
  const woven = ['平缂 plain'];
  if (c.outlineCells) woven.push('勾 outline');
  if (c.qiangCells) {
    const subs = new Set<QiangSub>();
    // Only subtypes the build actually wove: on a live boundary that got teeth.
    a.boundaries.forEach((list, id) => {
      if (!b.regions.boundaries[id] || c.qiangNoTeeth.includes(id)) return;
      for (const t of list) if (t.kind === 'qiang' && WOVEN_QIANG.has(t.sub)) subs.add(t.sub);
    });
    woven.push(`戗 qiang: ${[...subs].map((x) => QIANG_ZH[x]).join(' · ') || '—'}`);
  }
  if (c.guanCells) woven.push('掼 guan');
  if (c.joins) woven.push('搭梭 join');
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
  const mono = 'ui-monospace, "SF Mono", Menlo, monospace';
  ctx.fillStyle = '#1d1b18';
  ctx.font = `600 52px ${serif}`;
  ctx.fillText('缂丝 · 织造数据卡', 80, 120);
  ctx.font = `22px ${mono}`;
  ctx.fillStyle = '#6b655c';
  ctx.fillText('KESI weaving data card — counts from the weaving rules', 80, 160);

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
  let y = 250;
  for (const row of dataCardRows(inp)) {
    ctx.fillStyle = '#1d1b18';
    ctx.font = `30px ${serif}`;
    ctx.fillText(row.zh, cx, y);
    ctx.font = `18px ${mono}`;
    ctx.fillStyle = '#6b655c';
    ctx.fillText(row.en, cx + 130, y - 4);
    ctx.font = `600 32px ${mono}`;
    ctx.fillStyle = '#1d1b18';
    ctx.textAlign = 'right';
    ctx.fillText(row.value, W - 80, y);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(29,27,24,0.15)';
    ctx.beginPath();
    ctx.moveTo(cx, y + 16);
    ctx.lineTo(W - 80, y + 16);
    ctx.stroke();
    y += 56;
  }
  const tech = dataCardTechniques(inp);
  y += 20;
  ctx.font = `26px ${serif}`;
  ctx.fillStyle = '#1d1b18';
  ctx.fillText('织法 techniques', cx, y);
  ctx.font = `20px ${serif}`;
  y = wrapText(ctx, tech.woven.join('   '), cx, y + 36, W - 80 - cx, 28);
  if (tech.pending.length) {
    ctx.fillStyle = '#8a4b2a';
    wrapText(ctx, `已记录、未织 recorded, not woven: ${tech.pending.join(', ')}`, cx, y + 6, W - 80 - cx, 28);
  }
  ctx.font = `16px ${mono}`;
  ctx.fillStyle = '#6b655c';
  ctx.fillText('只列计数；不含工时、尺寸或密度换算。 Counts only: no hand time, sizes or densities.', 80, H - 60);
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
