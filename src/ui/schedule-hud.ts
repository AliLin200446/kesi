/**
 * Weave-stage captions for region scheduling (SPEC §5.3: "配一句标注说明为什么").
 * The weaving layer gives codes (ScheduleResult.why / how); the words live here.
 */
import type { Regions } from '../contracts';
import { DEFAULT_THREADS } from '../weave/drawing';
import {
  HOW_FALLBACK,
  HOW_SAME_COLOUR,
  WHY_CONTINUE,
  WHY_POCKET,
  WHY_RISE,
  WHY_ROWS,
  WHY_RUN_END,
  WHY_START,
  WHY_WAIT_BELOW,
  type ScheduleResult,
} from '../weave/schedule';

const rgb = (pal: Uint8Array, c: number) => `rgb(${pal[c * 3]},${pal[c * 3 + 1]},${pal[c * 3 + 2]})`;

function threadName(pal: Uint8Array, c: number): string {
  const t = DEFAULT_THREADS[c];
  if (t) {
    const h = t.hex.replace('#', '');
    const same = [0, 1, 2].every((k) => parseInt(h.slice(k * 2, k * 2 + 2), 16) === pal[c * 3 + k]);
    if (same) return t.zh;
  }
  return `#${c}`;
}

function chip(pal: Uint8Array, c: number): string {
  return `<i class="chip" style="background:${rgb(pal, c)}"></i>${threadName(pal, c)}`;
}

function reason(sch: ScheduleResult, k: number, reg: Regions, pal: Uint8Array): string {
  const c = sch.stepColor[k];
  const prev = k > 0 ? sch.stepColor[k - 1] : c;
  const how = sch.how[k] === HOW_SAME_COLOUR
    ? '<span class="en"> · 同色优先 same colour first</span>'
    : sch.how[k] === HOW_FALLBACK ? '<span class="en"> · 容差放宽 tolerance relaxed</span>' : '';
  switch (sch.why[k]) {
    case WHY_START:
      return `<span class="zh">从最低、最左的一段开织。</span><span class="en">Start at the lowest, leftmost segment.</span>`;
    case WHY_RUN_END: {
      const same = sch.how[k] === HOW_SAME_COLOUR;
      return `<span class="zh">${chip(pal, prev)} 这一块织完，剪线留头；换到${same ? '同色的' : '最低处的'} ${chip(pal, c)}。</span><span class="en">That block is done (cut, tails left); next, ${same ? 'the lowest ready block of the same colour' : 'the lowest ready block'}.</span>${same ? '' : how}`;
    }
    case WHY_RISE:
      return `<span class="zh">${chip(pal, prev)} 已比邻区高出上限，再高会把旁边的经线拉歪；先织 ${chip(pal, c)}。</span><span class="en">It stands as high above its neighbour as allowed; higher would pull the warps aside. Weave elsewhere first.</span>${how}`;
    case WHY_POCKET:
      return `<span class="zh">再织高会留下一条又窄又深的沟，木梳伸不进去；先填 ${chip(pal, c)}。</span><span class="en">Going higher would leave a narrow, deep pocket the comb cannot reach. Fill it first.</span>${how}`;
    case WHY_WAIT_BELOW: {
      const b = sch.blockedBy[k];
      const bc = b >= 0 ? reg.regions[b]?.color ?? c : c;
      return `<span class="zh">${chip(pal, prev)} 的上一行跨到 ${chip(pal, bc)} 的经线上，要等它先织到这一行；先织 ${chip(pal, c)}。</span><span class="en">Its next row spans warps that are not woven up to it yet: wait for the block below.</span>${how}`;
    }
    case WHY_ROWS:
      return `<span class="zh">逐行：第 ${sch.stepRow[k]} 行，从左到右。</span><span class="en">Row by row: row ${sch.stepRow[k]}, left to right.</span>`;
    default:
      return '';
  }
}

/** Current step, and why the shuttle is where it is (the last switch). */
export function renderStepCaption(sch: ScheduleResult, k: number, reg: Regions, pal: Uint8Array): string {
  let j = k;
  while (j > 0 && sch.why[j] === WHY_CONTINUE) j--;
  const climbing = j < k ? `<br><span class="zh">${chip(pal, sch.stepColor[k])} 同一只梭子接着往上（第 ${sch.stepRow[k]} 行）。</span><span class="en">The same shuttle keeps climbing (row ${sch.stepRow[k]}).</span>` : '';
  return reason(sch, j, reg, pal) + climbing;
}

/** Progress of the largest regions: woven cells / cells, from schedule.order. */
export function renderSchedule(sch: ScheduleResult, k: number, reg: Regions, pal: Uint8Array): string {
  const done = new Uint32Array(reg.regions.length);
  for (let i = 0; i < sch.order.length; i++) if (sch.order[i] < k) done[reg.regionId[i]]++;
  const top = [...reg.regions].sort((a, b) => b.cellCount - a.cellCount).slice(0, 6);
  return top
    .map((r) => {
      const f = done[r.id] / Math.max(1, r.cellCount);
      return `<div class="rbar"><i class="chip" style="background:${rgb(pal, r.color)}"></i><span class="track"><span style="width:${(f * 100).toFixed(1)}%"></span></span><span class="pct">${Math.round(f * 100)}%</span></div>`;
    })
    .join('');
}
