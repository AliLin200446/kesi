/**
 * Discrete weft-thread selection, never an RGB/image-space blend.
 *
 * 1. Rasterise distances from ORIGINAL four-connected A|B edges (finite
 *    cell-edge segments) to cell centres in warp-pitch units. Scale y by
 *    cellAspect. Only distinct pairs with 0 < CIE76 Delta E < maxDeltaE
 *    participate; a cell must originally belong to that pair. Pick the
 *    nearest eligible edge; equal distances use the lexicographically
 *    smaller (A,B) palette indices. This makes junctions deterministic.
 * 2. Project each original cell Lab onto the selected A->B Lab segment,
 *    clamping the mixture t to [0,1]. A/B are ordered by palette index.
 * 3. Select B when t >= (rank + 0.5)/period. Long/short use a horizontal
 *    ramp shifted one warp per row, with periods 2*round(toothLength) and
 *    round(toothLength). Their minimum period is 3: period 2 at t=1/2
 *    cannot interrupt vertical boundaries under detectSlits(..., 3).
 *    Comb uses two fixed banks of L=round(toothLength) warps. In each
 *    L-row cycle ell decreases L..1. Of n selected B cells in a 2L tile,
 *    the left bank receives clamp(round(n*ell/L), n-L, L); the right bank
 *    gets the remainder. Each bank is filled contiguously from its left.
 *    This defines a rank permutation: the first comb tooth shrinks and
 *    the second grows, preserving the mixture count. At t=1/2 their
 *    lengths are ell and L-ell. The cycle reset is intentionally abrupt.
 * 4. A same-pair horizontal band run must fit a full period, and the
 *    requested physical bandWidth must also be >= period. Otherwise
 *    retain the input, set fallback=1 and qiang=0. No slit flags are hidden;
 *    the normal slit/join planner handles these flat-weave boundaries.
 *
 * For constant t on complete same-pair periods, B coverage differs from t
 * by at most 1/(2*period). For long/short, a stable constant-t band has no
 * three-row boundary runs in its interior: the two endpoints advance one
 * warp each row. Clipped band seams, rapidly varying t, and nearest-pair
 * changes at multicolour junctions can still make slits. These remain real
 * boundaries for detectSlits; no guarantee is made for arbitrary crops or
 * incomplete periods. Comb intentionally permits aligned comb shoulders.
 *
 * Layout is row-major, row 0 at the bottom. Inputs are never modified.
 */
export type QiangMode = 'off' | 'long' | 'short' | 'comb';

export interface QiangOptions {
  mode: QiangMode;
  bandWidth: number;
  toothLength: number;
  maxDeltaE: number;
}

export function applyQiang(
  color: Uint8Array,
  cellLab: Float32Array,
  paletteLab: Float32Array,
  warps: number,
  rows: number,
  cellAspect: number,
  opt: QiangOptions,
): { color: Uint8Array; qiang: Uint8Array; fallback: Uint8Array } {
  if (!Number.isInteger(warps) || !Number.isInteger(rows) || warps < 0 || rows < 0 ||
      color.length !== warps * rows || cellLab.length !== color.length * 3) {
    throw new RangeError('Invalid colour/Lab grid');
  }
  if (!paletteLab.length || paletteLab.length % 3 || paletteLab.length > 256 * 3 ||
      !paletteLab.every(Number.isFinite) || !cellLab.every(Number.isFinite) ||
      color.some(c => c * 3 >= paletteLab.length)) throw new RangeError('Invalid Lab values or colour index');
  if (!Number.isFinite(cellAspect) || cellAspect <= 0 ||
      !['off', 'long', 'short', 'comb'].includes(opt.mode) ||
      !Number.isFinite(opt.bandWidth) || opt.bandWidth < 0 ||
      !Number.isFinite(opt.toothLength) || opt.toothLength <= 0 ||
      !Number.isFinite(opt.maxDeltaE) || opt.maxDeltaE < 0) throw new RangeError('Invalid qiang options');

  const out = color.slice();
  const qiang = new Uint8Array(color.length);
  // Per-cell degradation marker, separate from the frozen state flag bits.
  const fallback = new Uint8Array(color.length);
  if (opt.mode === 'off' || !color.length || opt.bandWidth === 0 || opt.maxDeltaE === 0) {
    return { color: out, qiang, fallback };
  }
  const length = Math.max(1, Math.round(opt.toothLength));
  const period = opt.mode === 'comb' ? 2 * length : Math.max(3, (opt.mode === 'long' ? 2 : 1) * length);
  const radius = opt.bandWidth / 2;
  const pairA = new Uint16Array(color.length).fill(256);
  const pairB = new Uint16Array(color.length).fill(256);
  const distance = new Float64Array(color.length).fill(Infinity);
  const pairDistance = new Map<number, number>();

  // A vertical edge is at (w+0.5,r), a horizontal edge at (w,r+0.5).
  function edge(i: number, j: number, w: number, r: number, vertical: boolean): void {
    const a = Math.min(color[i], color[j]), b = Math.max(color[i], color[j]);
    if (a === b) return;
    const key = a * 256 + b;
    let delta = pairDistance.get(key);
    if (delta === undefined) {
      delta = Math.hypot(paletteLab[a * 3] - paletteLab[b * 3],
        paletteLab[a * 3 + 1] - paletteLab[b * 3 + 1],
        paletteLab[a * 3 + 2] - paletteLab[b * 3 + 2]);
      pairDistance.set(key, delta);
    }
    // Identical Lab entries have no defined projection direction.
    if (delta === 0 || delta >= opt.maxDeltaE) return;
    const x = w + (vertical ? 0.5 : 0);
    const y = r + (vertical ? 0 : 0.5);
    const halfX = vertical ? 0 : 0.5;
    const halfY = vertical ? 0.5 : 0;
    const loW = Math.max(0, Math.ceil(x - halfX - radius));
    const hiW = Math.min(warps - 1, Math.floor(x + halfX + radius));
    const loR = Math.max(0, Math.ceil(y - halfY - radius / cellAspect));
    const hiR = Math.min(rows - 1, Math.floor(y + halfY + radius / cellAspect));
    for (let rr = loR; rr <= hiR; rr++) {
      const dy = Math.max(0, Math.abs(rr - y) - halfY) * cellAspect;
      for (let ww = loW; ww <= hiW; ww++) {
        const at = rr * warps + ww;
        if (color[at] !== a && color[at] !== b) continue;
        const dx = Math.max(0, Math.abs(ww - x) - halfX);
        const d = Math.hypot(dx, dy);
        if (d > radius) continue;
        if (d < distance[at] || (d === distance[at] && key < pairA[at] * 256 + pairB[at])) {
          distance[at] = d;
          pairA[at] = a;
          pairB[at] = b;
        }
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let w = 0; w < warps; w++) {
      const i = r * warps + w;
      if (w + 1 < warps) edge(i, i + 1, w, r, true);
      if (r + 1 < rows) edge(i, i + warps, w, r, false);
    }
  }

  for (let r = 0; r < rows; r++) {
    // Allocate ranks only if a complete period can fit on the cloth.
    let combRank: Uint32Array | undefined;
    if (opt.mode === 'comb' && period <= warps && opt.bandWidth >= period) {
      combRank = new Uint32Array(period);
      const ell = length - r % length;
      let left = 0, right = 0;
      for (let n = 1; n <= period; n++) {
        const nextLeft = Math.min(length, Math.max(n - length, Math.round(n * ell / length)));
        if (nextLeft > left) combRank[left++] = n - 1;
        else combRank[length + right++] = n - 1;
      }
    }
    let w = 0;
    while (w < warps) {
      const start = w, i = r * warps + w;
      const a = pairA[i], b = pairB[i];
      while (w < warps && pairA[r * warps + w] === a && pairB[r * warps + w] === b) w++;
      if (a === 256) continue;
      const narrow = opt.bandWidth < period || w - start < period;
      const dl = paletteLab[b * 3] - paletteLab[a * 3];
      const da = paletteLab[b * 3 + 1] - paletteLab[a * 3 + 1];
      const db = paletteLab[b * 3 + 2] - paletteLab[a * 3 + 2];
      const norm = dl * dl + da * da + db * db;
      for (let x = start; x < w; x++) {
        const at = r * warps + x;
        if (narrow) {
          fallback[at] = 1;
          continue;
        }
        const t = Math.min(1, Math.max(0,
          ((cellLab[at * 3] - paletteLab[a * 3]) * dl +
           (cellLab[at * 3 + 1] - paletteLab[a * 3 + 1]) * da +
           (cellLab[at * 3 + 2] - paletteLab[a * 3 + 2]) * db) / norm));
        const rank = combRank ? combRank[x % period] : ((x - r) % period + period) % period;
        out[at] = t >= (rank + 0.5) / period ? b : a;
        qiang[at] = 1;
      }
    }
  }
  return { color: out, qiang, fallback };
}
