/** Text read-outs: stats, palette strip, hover. Plain DOM, no framework. */
import type { BuildResult } from '../weave/build';
import { FLAG_SLIT_LEFT, FLAG_SLIT_RIGHT } from '../weave/state';

const $ = (id: string) => document.getElementById(id)!;

export function renderStats(b: BuildResult & { pending?: { regions: number[]; boundaries: number[] } }): void {
  const { state: s, stats } = b;
  const pending = b.pending ? b.pending.regions.length + b.pending.boundaries.length : 0;
  const longest = stats.slitLengths.length ? Math.max(...stats.slitLengths) : 0;
  $('stats').innerHTML = [
    `<span class="zh">经</span> warps   <b>${s.warps}</b>`,
    `<span class="zh">纬</span> rows    <b>${s.rows}</b>   cell h/w ${s.cellAspect.toFixed(2)}`,
    `<span class="zh">色</span> colours <b>${s.paletteSize}</b>`,
    `<span class="zh">梭</span> shuttle passes <b>${stats.totalShuttlePasses.toLocaleString()}</b>`,
    `   per row  mean <b>${stats.meanShuttlesPerRow.toFixed(1)}</b>  max <b>${stats.maxShuttlesPerRow}</b>`,
    `<span class="zh">缝</span> slits <b>${stats.slitLengths.length}</b>  longest <b>${longest}</b> rows${b.joinCount ? `   <span class="zh">搭梭</span> joins <b>${b.joinCount}</b>` : ''}`,
    b.qiangCells || b.outlineCells || b.qiangFallbackCells
      ? `<span class="zh">戗</span> qiang cells <b>${b.qiangCells}</b>   <span class="zh">勾</span> outline cells <b>${b.outlineCells}</b>${b.qiangFallbackCells ? `   qiang fallback <b>${b.qiangFallbackCells}</b> (too narrow for one period)` : ''}`
      : '',
    pending ? `<span class="zh">待织</span> ${pending} technique(s) recorded, woven from phase 3` : '',
    `   build ${Object.entries(b.timings).map(([k, v]) => `${k} ${v.toFixed(0)}ms`).join(' · ')}`,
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

export function renderHover(b: BuildResult | null, warp: number, row: number): void {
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
  const slit = [f & FLAG_SLIT_LEFT ? 'left' : '', f & FLAG_SLIT_RIGHT ? 'right' : ''].filter(Boolean).join('+');
  el.innerHTML = [
    `row <b>${row}</b>  warp <b>${warp}</b>  colour <b>#${s.color[i]}</b>`,
    `<span class="zh">本纬梭数</span> shuttles in this row <b>${segs.length}</b>   this pass warps ${seg.start}–${seg.end - 1}`,
    slit ? `<span class="zh">缝</span> slit ${slit}` : '',
  ].join('\n');
}
