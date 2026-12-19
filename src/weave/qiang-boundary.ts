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
 * A tooth stops before it would cross its target region in that row (at least
 * one target cell stays): crossing it would merge with whatever lies beyond.
 * An edge whose target run is a single cell takes no tooth and counts as
 * fallback.
 */
import type { BoundaryTechnique, Regions } from '../contracts';
import { FENGWEI_DENSITY_DEFAULT, FENGWEI_ROOT_ROWS_DEFAULT, MUSHU_PITCH_DEFAULT } from './craft-constants';

export type BoundaryQiang = Extract<BoundaryTechnique, { kind: 'qiang' }>;

export interface QiangOutcome {
  /** Cells repainted by teeth. */
  cells: number;
  /** Teeth that found no room (target run one cell wide). */
  fallback: number;
}

/** Tooth lengths for a subtype, from the boundary's two user parameters (CONTRACT §9). */
export function qiangLengths(t: BoundaryQiang): { long: number; short: number; min: number; max: number } {
  const long = Math.max(1, Math.round(t.bandWidth / 2));
  const short = Math.max(1, Math.min(long, Math.round(t.tooth)));
  const min = Math.max(1, Math.round(2 * t.tooth));
  const max = Math.max(min, Math.round(2.5 * t.bandWidth));
  return { long, short, min, max };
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

/**
 * Apply one boundary's 戗 in place. `base` is the colour grid before any
 * 戗 (teeth take their colour from it, so teeth never chain); `cells` is
 * written. `kind[i]` is set to 2 (TechLayer 戗) and `owner[i]` to the
 * boundary on painted cells, so slits at tooth tips follow that boundary's
 * slit / join setting.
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
  const out: QiangOutcome = { cells: 0, fallback: 0 };
  const bd = reg.boundaries[bid];
  if (!bd || warps < 2) return out;
  const gaps = warps - 1;
  const byRow = new Map<number, number[]>();
  for (const e of bd.vEdges) {
    const r = Math.floor(e / gaps);
    let list = byRow.get(r);
    if (!list) byRow.set(r, (list = []));
    list.push(e - r * gaps);
  }

  /** Tooth from region `src` into the other region at every edge of row r. */
  const tooth = (r: number, src: number, len: number) => {
    if (len < 1) return;
    for (const g of byRow.get(r) ?? []) {
      const left = r * warps + g;
      const srcLeft = reg.regionId[left] === src;
      const from = srcLeft ? left : left + 1;
      const dir = srcLeft ? 1 : -1;
      const dst = reg.regionId[from + dir];
      // Run of target cells from the edge, stopping at the row's end.
      let run = 0;
      for (let w = g + (srcLeft ? 1 : 0); w >= 0 && w < warps && run <= len; w += dir) {
        if (reg.regionId[r * warps + w] !== dst) break;
        run++;
      }
      const n = Math.min(len, run - 1);
      if (n < 1) {
        out.fallback++;
        continue;
      }
      const color = base[from];
      for (let k = 1; k <= n; k++) {
        const i = from + dir * k;
        if (cells[i] !== color) out.cells++;
        cells[i] = color;
        if (kind) kind[i] = 2;
        if (owner) owner[i] = bid;
      }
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
    for (const r of byRow.keys()) if (r % pitch === 0) tooth(r, dark, L.short);
  } else if (t.sub === 'fengwei') {
    const rootRows = Math.max(1, Math.round(t.params?.rootRows ?? FENGWEI_ROOT_ROWS_DEFAULT));
    const density = t.params?.density ?? FENGWEI_DENSITY_DEFAULT;
    const h = Math.floor(rootRows / 2);
    for (let rc = 0; rc < rows; rc += rootRows) {
      const root = rc + h;
      if (hash01(seed, bid, root, 1) >= density) continue;
      const len = L.min + Math.floor(hash01(seed, bid, root, 2) * (L.max - L.min + 1));
      const src = (rc / rootRows) % 2 === 0 ? P : Q;
      for (let dr = -h; dr <= h; dr++) {
        const r = root + dr;
        if (r < 0 || r >= rows) continue;
        tooth(r, src, Math.round(len * (1 - Math.abs(dr) / (h + 1))));
      }
    }
  }
  return out;
}
