/** Text read-outs: stats, hover, toast. Plain DOM, no framework. */
import type { DrawingBuild } from '../weave/assemble';
import { FLAG_JOIN_LEFT, FLAG_JOIN_RIGHT, FLAG_SLIT_LEFT, FLAG_SLIT_RIGHT } from '../weave/state';

const $ = (id: string) => document.getElementById(id)!;

/** TechLayer R code → name (CONTRACT §5.2). */
export const TECH_NAMES: Record<number, string> = { 0: '平缂 plain', 1: '勾 outline', 2: '戗 qiang', 4: '掼 guan' };

/** Counts as SPEC §6.6 defines them: picks, segments and rows are kept apart; no times or lengths. */
export function renderStats(b: DrawingBuild, slitMinRun: number, tails?: { runs: number; tails: number; drawn: number } | null): void {
  const { state: s, counts: c } = b;
  const tech = [
    c.outlineCells ? `<span class="zh">勾</span> <b>${c.outlineCells}</b>` : '',
    c.qiangCells || c.qiangFallback ? `<span class="zh">戗</span> <b>${c.qiangCells}</b>${c.qiangFallback ? ` (${c.qiangFallback} 处无处出齿 · no room for teeth)` : ''}` : '',
    c.guanCells ? `<span class="zh">掼</span> <b>${c.guanCells}</b>` : '',
  ].filter(Boolean);
  $('stats').innerHTML = [
    `<span class="zh">经</span> warps <b>${s.warps}</b>   <span class="zh">纬</span> design rows <b>${s.rows}</b>`,
    `<span class="zh">色</span> colours <b>${c.colours}</b>`,
    `<span class="zh">引纬</span> picks <b>${c.picks.toLocaleString()}</b>   segments <b>${c.segments.toLocaleString()}</b>`,
    `<span class="zh">缝</span> slits <b>${c.slits}</b>${slitMinRun > 1 ? ` (≥ ${slitMinRun} rows)` : ''}   cells <b>${c.slitCells}</b>   longest <b>${c.longestSlit}</b> rows`,
    c.joins ? `<span class="zh">搭梭</span> joins <b>${c.joins}</b>` : '',
    tails ? `<span class="zh">梭子段</span> runs <b>${tails.runs.toLocaleString()}</b>   <span class="zh">线头</span> tails <b>${tails.tails.toLocaleString()}</b>${import.meta.env.DEV && tails.drawn < tails.tails ? ` (${tails.drawn.toLocaleString()} drawn, rest as fuzz)` : ''}` : '',
    tech.length ? `${tech.join('   ')}  cells` : '',
    c.qiangNoTeeth.length ? `<span class="zh">戗</span> ${c.qiangNoTeeth.length} 条水平交界无竖边出齿 · ${c.qiangNoTeeth.length === 1 ? 'a horizontal boundary has' : 'horizontal boundaries have'} no vertical edge for teeth` : '',
    // Build timings are for development only.
    import.meta.env.DEV ? `   build ${Object.entries(b.timings).map(([k, v]) => `${k} ${v.toFixed(0)}ms`).join(' · ')}` : '',
  ].filter(Boolean).join('\n');
}

export function setSourceName(name: string): void {
  $('source').textContent = `画稿 ${name}`;
}

let toastTimer = 0;
export function toast(msg: string): void {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('on'), 3500);
}

export function renderHover(b: DrawingBuild | null, warp: number, row: number): void {
  const el = $('hover');
  if (!b || warp < 0 || row < 0 || warp >= b.state.warps || row >= b.state.rows) {
    el.textContent = '';
    return;
  }
  const s = b.state;
  const i = row * s.warps + warp;
  const segs = s.segments[row];
  const seg = segs[s.segmentIndex[i]];
  const f = s.flags[i];
  const side = (l: number, r: number) => [f & l ? 'left' : '', f & r ? 'right' : ''].filter(Boolean).join('+');
  const slit = side(FLAG_SLIT_LEFT, FLAG_SLIT_RIGHT);
  const join = side(FLAG_JOIN_LEFT, FLAG_JOIN_RIGHT);
  el.innerHTML = [
    `row <b>${row}</b>  warp <b>${warp}</b>  colour <b>#${s.color[i]}</b>  <span class="zh">${TECH_NAMES[b.techKind[i]] ?? ''}</span>`,
    `<span class="zh">本纬段数</span> segments in this row <b>${segs.length}</b>   this one warps ${seg.start}–${seg.end - 1}`,
    slit ? `<span class="zh">缝</span> slit ${slit}` : '',
    join ? `<span class="zh">搭梭</span> join ${join}` : '',
  ].filter(Boolean).join('\n');
}
