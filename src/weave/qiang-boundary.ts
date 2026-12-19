/**
 * 戗 on one boundary (kesi-reference §6, reference V5). Teeth are horizontal:
 * along the weft, starting at the boundary's vertical edge in that row and
 * running into the other region. A tooth carries the colour the source side
 * has at the edge (after 掼 / 结), so 戗 stacks on top of region techniques.
 * Every tooth tip is a colour change in the row, so it is a short slit: 戗
 * breaks a long slit into many short ones, it does not remove slits.
 *
 * Subtypes (P = region `a`, Q = region `b` of the boundary; lengths in warp
 * pitches; all defaults TODO: verify, CONTRACT §9):
 *  - 长短戗 changduan: rows cycle P→Q long, Q→P short, P→Q short, Q→P long.
 *    long = bandWidth / 2, short = tooth (≤ long).
 *  - 木梳戗 mushu: every `pitch` rows, an equal-length tooth (= tooth) from
 *    the darker region into the lighter one, like a comb.
 *  - 凤尾戗 fengwei: tapering strokes. A root spans `rootRows` rows; the
 *    middle row is longest, rows further out are shorter (the tip is one row).
 *    Roots alternate direction P→Q / Q→P; each root position starts a stroke
 *    with chance `density`; length is drawn from [2·tooth, 2.5·bandWidth] by
 *    a deterministic hash of (seed, boundary, row).
 * Teeth are collected from every 戗 boundary first, then placed: the teeth
 * entering one run of a region in one row (at most one from each end, from
 * the same or from different boundaries) share it so that at least one cell
 * of the run stays its own (CONTRACT §9). Crossing it would erase the region
 * in that row. When both ends ask for more than fits, the room is split in
 * proportion to the requested lengths; a tooth left with no cell counts as
 * fallback.
 *
 * 长短戗's 4-row cycle is a 4-level threshold sequence: averaged over a
 * cycle, the share of P falls in steps 1 → ¾ → ½ → ¼ → 0 across the band, so
 * tooth lengths follow a linear mixing ratio (kesi-reference §6: "齿长分布由
 * 混合比决定").
 *
 * Teeth leave from vertical edges only (they run along the weft). A boundary
 * with no vertical edge, e.g. between two stacked bands, gets no teeth;
 * `qiangToothRequests` reports that so the UI can say so.
 */
import type { BoundaryTechnique, Regions } from '../contracts';
import {
  FENGWEI_DENSITY_DEFAULT,
  FENGWEI_MAX_PER_BAND,
  FENGWEI_MIN_PER_TOOTH,
  FENGWEI_ROOT_ROWS_DEFAULT,
  MUSHU_PITCH_DEFAULT,
  QIANG_LONG_PER_BAND,
} from './craft-constants';

export type BoundaryQiang = Extract<BoundaryTechnique, { kind: 'qiang' }>;

export interface QiangOutcome {
  /** Cells repainted by teeth. */
  cells: number;
  /** Teeth that found no room (target run one cell wide). */
  fallback: number;
}

/** Tooth lengths for a subtype, from the boundary's two user parameters (CONTRACT §9). */
export function qiangLengths(t: BoundaryQiang): { long: number; short: number; tooth: number; min: number; max: number } {
  const long = Math.max(1, Math.round(QIANG_LONG_PER_BAND * t.bandWidth));
  const tooth = Math.max(1, Math.round(t.tooth));
  const short = Math.min(long, tooth);
  const min = Math.max(1, Math.round(FENGWEI_MIN_PER_TOOTH * t.tooth));
  const max = Math.max(min, Math.round(FENGWEI_MAX_PER_BAND * t.bandWidth));
  return { long, short, tooth, min, max };
}

export function hash01(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h ^= x | 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

/** One requested tooth: from cell `from` (source side, at the edge) `len` cells in direction `dir`. */
export interface ToothRequest {
  row: number;
  from: number;
  dir: 1 | -1;
  len: number;
  bid: number;
}

/** The teeth one boundary asks for (before sharing runs), and whether it has any vertical edge at all. */
export function qiangToothRequests(
  reg: Regions,
  warps: number,
  rows: number,
  paletteL: (color: number) => number,
  bid: number,
  t: BoundaryQiang,
  seed: number,
): { requests: ToothRequest[]; hasVerticalEdge: boolean } {
  const requests: ToothRequest[] = [];
  const bd = reg.boundaries[bid];
  if (!bd || warps < 2) return { requests, hasVerticalEdge: false };
  const gaps = warps - 1;
  const byRow = new Map<number, number[]>();
  for (const e of bd.vEdges) {
    const r = Math.floor(e / gaps);
    let list = byRow.get(r);
    if (!list) byRow.set(r, (list = []));
    list.push(e - r * gaps);
  }
  const tooth = (r: number, src: number, len: number) => {
    if (len < 1) return;
    for (const g of byRow.get(r) ?? []) {
      const left = r * warps + g;
      const srcLeft = reg.regionId[left] === src;
      requests.push({ row: r, from: srcLeft ? left : left + 1, dir: srcLeft ? 1 : -1, len, bid });
    }
  };
  const L = qiangLengths(t);
  const P = bd.a, Q = bd.b;
  if (t.sub === 'changduan') {
    for (const r of byRow.keys()) {
      const k = r % 4;
      tooth(r, k === 0 || k === 2 ? P : Q, k === 0 || k === 3 ? L.long : L.short);
    }
  } else if (t.sub === 'mushu') {
    const pitch = Math.max(1, Math.round(t.params?.pitch ?? MUSHU_PITCH_DEFAULT));
    const lp = paletteL(reg.regions[P].color), lq = paletteL(reg.regions[Q].color);
    const dark = lq < lp ? Q : P;
    for (const r of byRow.keys()) if (r % pitch === 0) tooth(r, dark, L.tooth);
  } else if (t.sub === 'fengwei') {
    const rootRows = Math.max(1, Math.round(t.params?.rootRows ?? FENGWEI_ROOT_ROWS_DEFAULT));
    const density = t.params?.density ?? FENGWEI_DENSITY_DEFAULT;
    const h = Math.floor(rootRows / 2);
    // Keyed by the two colours, not the boundary id: ids are renumbered by
    // unrelated edits, colours are not, so strokes stay put.
    const ca = reg.regions[P].color, cb = reg.regions[Q].color;
    for (let rc = 0; rc < rows; rc += rootRows) {
      const root = rc + h;
      if (hash01(seed, ca, cb, root, 1) >= density) continue;
      const len = L.min + Math.floor(hash01(seed, ca, cb, root, 2) * (L.max - L.min + 1));
      const src = (rc / rootRows) % 2 === 0 ? P : Q;
      for (let dr = -h; dr <= h; dr++) {
        const r = root + dr;
        if (r < 0 || r >= rows) continue;
        tooth(r, src, Math.round(len * (1 - Math.abs(dr) / (h + 1))));
      }
    }
  }
  return { requests, hasVerticalEdge: bd.vEdges.length > 0 };
}

/**
 * Place teeth. Requests entering the same run (row, region) from its two ends
 * share it, keeping one cell; duplicates at one end keep the longest.
 * Colours come from `base` (before any 戗); `cells`, `kind`, `owner` are written.
 */
export function placeTeeth(
  requests: ToothRequest[],
  base: Uint8Array,
  cells: Uint8Array,
  reg: Regions,
  warps: number,
  kind?: Uint8Array,
  owner?: Int32Array,
): QiangOutcome {
  const out: QiangOutcome = { cells: 0, fallback: 0 };
  // Group by target run: key = first cell of the run.
  const runs = new Map<number, { lo: number; hi: number; left?: ToothRequest; right?: ToothRequest }>();
  for (const q of requests) {
    const t0 = q.from + q.dir; // first target cell
    const id = reg.regionId[t0];
    const rowStart = q.row * warps, rowEnd = rowStart + warps - 1;
    let lo = t0, hi = t0;
    while (lo > rowStart && reg.regionId[lo - 1] === id) lo--;
    while (hi < rowEnd && reg.regionId[hi + 1] === id) hi++;
    let run = runs.get(lo);
    if (!run) runs.set(lo, (run = { lo, hi }));
    const end = q.dir === 1 ? 'left' : 'right'; // a rightward tooth enters at the run's left end
    const prev = run[end];
    // A shorter duplicate at the same end is superseded, not a failure.
    if (!prev || q.len > prev.len) run[end] = q;
  }
  for (const run of runs.values()) {
    const room = run.hi - run.lo; // width − 1
    const l = run.left?.len ?? 0, r = run.right?.len ?? 0;
    let nl = l, nr = r;
    if (l + r > room) {
      if (!run.right) nl = room;
      else if (!run.left) nr = room;
      else {
        nl = Math.floor((room * l) / (l + r));
        nr = room - nl;
      }
    }
    const paint = (q: ToothRequest | undefined, n: number) => {
      if (!q) return;
      if (n < 1) {
        out.fallback++;
        return;
      }
      const color = base[q.from];
      for (let k = 1; k <= n; k++) {
        const i = q.from + q.dir * k;
        if (cells[i] !== color) out.cells++;
        cells[i] = color;
        if (kind) kind[i] = 2;
        if (owner) owner[i] = q.bid;
      }
    };
    paint(run.left, nl);
    paint(run.right, nr);
  }
  return out;
}

/**
 * One boundary's 戗 on its own (previews, tests): requests, then placement.
 * `kind[i]` is set to 2 (TechLayer 戗) and `owner[i]` to the boundary.
 */
export function applyBoundaryQiang(
  base: Uint8Array,
  cells: Uint8Array,
  reg: Regions,
  warps: number,
  rows: number,
  paletteL: (color: number) => number,
  bid: number,
  t: BoundaryQiang,
  seed: number,
  kind?: Uint8Array,
  owner?: Int32Array,
): QiangOutcome {
  const { requests } = qiangToothRequests(reg, warps, rows, paletteL, bid, t, seed);
  return placeTeeth(requests, base, cells, reg, warps, kind, owner);
}
