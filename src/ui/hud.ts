/**
 * Text read-outs: stats, hover, toast. Plain DOM, no framework. Stats, the
 * hover read-out and the drawing's name are the data layer: shown only with
 * `?debug=1` (style.css, ui/debug.ts).
 */
import type { DrawingBuild } from '../weave/assemble';
import { FLAG_JOIN_LEFT, FLAG_JOIN_RIGHT, FLAG_SLIT_LEFT, FLAG_SLIT_RIGHT } from '../weave/state';

const $ = (id: string) => document.getElementById(id)!;

/** TechLayer R code → name (CONTRACT §5.2). */
export const TECH_NAMES: Record<number, string> = { 0: '平缂 pingke', 1: '勾 gōu', 2: '戗 qiang', 4: '掼 guàn' };

/** Counts as SPEC §6.6 defines them: picks, segments and rows are kept apart; no times or lengths. */
export function renderStats(b: DrawingBuild, slitMinRun: number, tails?: { runs: number; tails: number; drawn: number } | null): void {
  const { state: s, counts: c } = b;
  const tech = [
    c.outlineCells ? `<b>${c.outlineCells}</b>` : '',
    c.qiangCells || c.qiangFallback ? `<b>${c.qiangCells}</b>${c.qiangFallback ? ` (${c.qiangFallback} with no room for teeth)` : ''}` : '',
    c.guanCells ? `<b>${c.guanCells}</b>` : '',
  ].filter(Boolean);
  $('stats').innerHTML = [
    `warps <b>${s.warps}</b>   design rows <b>${s.rows}</b>`,
    `colours <b>${c.colours}</b>`,
    `picks <b>${c.picks.toLocaleString()}</b>   segments <b>${c.segments.toLocaleString()}</b>`,
    `slits <b>${c.slits}</b>${slitMinRun > 1 ? ` (≥ ${slitMinRun} rows)` : ''}   cells <b>${c.slitCells}</b>   longest <b>${c.longestSlit}</b> rows`,
    c.joins ? `joins <b>${c.joins}</b>` : '',
    tails ? `runs <b>${tails.runs.toLocaleString()}</b>   tails <b>${tails.tails.toLocaleString()}</b>${import.meta.env.DEV && tails.drawn < tails.tails ? ` (${tails.drawn.toLocaleString()} drawn, rest as fuzz)` : ''}` : '',
    tech.length ? `${tech.join('   ')}  cells` : '',
    c.qiangNoTeeth.length ? `qiang: ${c.qiangNoTeeth.length === 1 ? 'a horizontal boundary has' : `${c.qiangNoTeeth.length} horizontal boundaries have`} no vertical edge for teeth` : '',
    // Build timings are for development only.
    import.meta.env.DEV ? `   build ${Object.entries(b.timings).map(([k, v]) => `${k} ${v.toFixed(0)}ms`).join(' · ')}` : '',
  ].filter(Boolean).join('\n');
}

export function setSourceName(name: string): void {
  $('source').textContent = `drawing: ${name}`;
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
    `row <b>${row}</b>  warp <b>${warp}</b>  colour <b>#${s.color[i]}</b>  `,
    `segments in this row <b>${segs.length}</b>   this one warps ${seg.start}–${seg.end - 1}`,
    slit ? `slit ${slit}` : '',
    join ? `join ${join}` : '',
  ].filter(Boolean).join('\n');
}
