/**
 * The drawing (画稿) as a cell grid, SPEC §5.1 / CONTRACT §3.1:
 * palettes, the procedural demo cloud, paint and fill, image drafts.
 * Grid convention: row 0 = bottom, index = row * warps + warp.
 */
import type { Drawing } from '../contracts';
import { labToLinear, linearToSrgb } from './color';
import { DRAW_PALETTE_SIZE, MAX_PALETTE_SIZE, ROW_RATIO_DEFAULT } from './craft-constants';
import { kmeansLab } from './quantize';
import { resampleToLab, type RGBAImage } from './resample';

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/**
 * The 12 default threads, one per shuttle above the loom (C1). A design
 * choice for the demo, not a historical palette. Slot 0 is the ground.
 */
export const DEFAULT_THREADS: { hex: string; zh: string; en: string }[] = [
  // Low-saturation, greyed dye colours (indigo, madder, ochre, moon white,
  // dark green): an aesthetic choice for this piece, not a claimed
  // historical palette. The ground (#0) is a quiet slate, so the pattern,
  // not the field, holds the eye. Every pair is at least 15 ΔE2000 apart,
  // and the ground at least 18.9 from every thread (checked by script).
  { hex: '#606a74', zh: '青灰', en: 'slate (ground)' },
  { hex: '#ebe5d6', zh: '月白', en: 'moon white' },
  { hex: '#d3aa9e', zh: '浅茜', en: 'pale madder' },
  { hex: '#a5503f', zh: '茜红', en: 'madder' },
  { hex: '#6b2f2b', zh: '深茜', en: 'deep madder' },
  { hex: '#28272b', zh: '墨', en: 'ink' },
  { hex: '#2a3d63', zh: '靛蓝', en: 'indigo' },
  { hex: '#8d9cb0', zh: '浅靛', en: 'pale indigo' },
  { hex: '#36503f', zh: '黛绿', en: 'dark green' },
  { hex: '#9daa8e', zh: '浅绿', en: 'sage' },
  { hex: '#bf9a58', zh: '赭黄', en: 'ochre' },
  { hex: '#795a3d', zh: '赭石', en: 'umber' },
];
if (DEFAULT_THREADS.length !== DRAW_PALETTE_SIZE) throw new Error('DEFAULT_THREADS must match DRAW_PALETTE_SIZE');

export function defaultPalette(): Uint8Array {
  return Uint8Array.from(DEFAULT_THREADS.flatMap((t) => hex(t.hex)));
}

/**
 * The expert thread rack (C1): 12 families × 8 values = 96 threads, laid out
 * like the spool rack in reference V6 — hue in columns, light to dark in rows.
 * Family 0 is neutral. Generated in Lab, so it is evenly spaced, not sourced.
 */
export function threadRack(): Uint8Array[] {
  const out: Uint8Array[] = [];
  const Ls = [92, 84, 74, 64, 54, 44, 34, 24];
  for (let f = 0; f < 12; f++) {
    for (const L of Ls) {
      const h = ((f - 1) * 360) / 11 + 15;
      const c = f === 0 ? 0 : 46 * Math.sin((Math.PI * Math.min(L, 96)) / 100) + 6;
      const a = c * Math.cos((h * Math.PI) / 180);
      const b = c * Math.sin((h * Math.PI) / 180);
      const lin = labToLinear(L, a, b);
      out.push(Uint8Array.from(lin.map((v) => Math.round(255 * linearToSrgb(Math.min(1, Math.max(0, v)))))));
    }
  }
  return out;
}

export function createDrawing(warps: number, rows: number, palette = defaultPalette(), rowRatio = ROW_RATIO_DEFAULT): Drawing {
  if (palette.length / 3 > MAX_PALETTE_SIZE) throw new RangeError('palette larger than MAX_PALETTE_SIZE');
  return { warps, rows, cellAspect: 1 / rowRatio, palette, cells: new Uint8Array(warps * rows) };
}

/** Paint a disc of `radius` cells (0 = one cell) in place; returns cells changed. */
export function paintDisc(d: Drawing, w: number, r: number, radius: number, color: number): number {
  let changed = 0;
  const R = Math.max(0, Math.floor(radius));
  for (let dr = -R; dr <= R; dr++)
    for (let dw = -R; dw <= R; dw++) {
      // Round brush in physical units: rows are cellAspect warps tall.
      if (R > 0 && dw * dw + (dr * d.cellAspect) ** 2 > (R + 0.5) ** 2) continue;
      const ww = w + dw;
      const rr = r + dr;
      if (ww < 0 || rr < 0 || ww >= d.warps || rr >= d.rows) continue;
      const i = rr * d.warps + ww;
      if (d.cells[i] !== color) {
        d.cells[i] = color;
        changed++;
      }
    }
  return changed;
}

/**
 * Cells a stroke passes from (w0, r0) to (w1, r1), excluding the start.
 * Steps are 4-connected (a diagonal step adds the corner cell), so a
 * one-cell line is one region, not a chain touching only at corners.
 */
export function strokeCells(w0: number, r0: number, w1: number, r1: number): [number, number][] {
  const out: [number, number][] = [];
  const dw = w1 - w0, dr = r1 - r0;
  const n = Math.max(Math.abs(dw), Math.abs(dr));
  let pw = w0, pr = r0;
  for (let k = 1; k <= n; k++) {
    const w = Math.round(w0 + (dw * k) / n), r = Math.round(r0 + (dr * k) / n);
    if (w !== pw && r !== pr) out.push([w, pr]);
    out.push([w, r]);
    pw = w;
    pr = r;
  }
  return out;
}

/** 4-connected flood fill in place from (w, r); returns cells changed. */
export function floodFill(d: Drawing, w: number, r: number, color: number): number {
  if (w < 0 || r < 0 || w >= d.warps || r >= d.rows) return 0;
  const start = r * d.warps + w;
  const from = d.cells[start];
  if (from === color) return 0;
  const stack = [start];
  d.cells[start] = color;
  let changed = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const ww = i % d.warps;
    const next = [ww > 0 ? i - 1 : -1, ww + 1 < d.warps ? i + 1 : -1, i - d.warps, i + d.warps];
    for (const j of next) {
      if (j < 0 || j >= d.cells.length || d.cells[j] !== from) continue;
      d.cells[j] = color;
      changed++;
      stack.push(j);
    }
  }
  return changed;
}

/** Image draft (C1): area-resample to the grid, k-means in Lab to `n` threads; the most used thread becomes slot 0 (ground). */
export function drawingFromImage(img: RGBAImage, warps: number, rows: number, n = MAX_PALETTE_SIZE, seed = 1, rowRatio = ROW_RATIO_DEFAULT): Drawing {
  const lab = resampleToLab(img, warps, rows);
  const q = kmeansLab(lab, Math.min(n, MAX_PALETTE_SIZE), seed);
  // Slot 0 is the ground (CONTRACT §3.1): the most used thread, not the
  // darkest one k-means puts first. Swap it into slot 0.
  const k = q.palette.length / 3;
  const counts = new Uint32Array(k);
  for (const c of q.indices) counts[c]++;
  let g = 0;
  for (let i = 1; i < k; i++) if (counts[i] > counts[g]) g = i;
  const palette = q.palette.slice();
  const cells = q.indices.slice();
  if (g !== 0) {
    palette.set(q.palette.subarray(g * 3, g * 3 + 3), 0);
    palette.set(q.palette.subarray(0, 3), g * 3);
    for (let i = 0; i < cells.length; i++) cells[i] = cells[i] === g ? 0 : cells[i] === 0 ? g : cells[i];
  }
  return { warps, rows, cellAspect: 1 / rowRatio, palette, cells, source: lab };
}

/**
 * The demo drawing (C9): a procedural ruyi-style cloud on the ground colour,
 * built from circles, a curl and a tapering tail. Flat colours only; the
 * techniques are added by the user. No copyrighted imagery.
 */
export function demoCloud(warps = 240, rows = 150, rowRatio = ROW_RATIO_DEFAULT): Drawing {
  const d = createDrawing(warps, rows, defaultPalette(), rowRatio);
  const H = rows / rowRatio; // physical height in warp pitches
  const WHITE = 1, MADDER = 3, OCHRE = 10, UMBER = 11; // small cloud: ochre with an umber band
  // Physical coordinates: x in warps, y in warp pitches (row * cellAspect).
  const lobes = [
    [0.56, 0.5, 0.13], [0.69, 0.56, 0.11], [0.45, 0.58, 0.1], [0.62, 0.68, 0.1],
    [0.76, 0.45, 0.09], [0.5, 0.42, 0.09], [0.65, 0.38, 0.08],
  ].map(([x, y, rad]) => [x * warps, y * H, rad * warps]);
  const inCloud = (x: number, y: number) => {
    for (const [cx, cy, rad] of lobes) if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) return true;
    // Tail: a tapering band sweeping left, slightly rising.
    const t = (0.5 * warps - x) / (0.42 * warps);
    if (t > 0 && t < 1) {
      const cy = (0.47 - 0.12 * t * t) * H;
      const half = 0.06 * warps * (1 - t) ** 1.3;
      if (Math.abs(y - cy) < half) return true;
    }
    return false;
  };
  // Curl: a red spiral ring inside the main lobe.
  const [ccx, ccy] = [0.6 * warps, 0.53 * H];
  const inCurl = (x: number, y: number) => {
    const dx = x - ccx, dy = y - ccy;
    const rr = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const spiral = (0.035 + 0.02 * ((ang + Math.PI) / (2 * Math.PI))) * warps;
    return Math.abs(rr - spiral) < 0.012 * warps && rr < 0.08 * warps;
  };
  // A small blue cloud, low right, for a second colour pair.
  const small = [[0.83, 0.2, 0.06], [0.9, 0.23, 0.05], [0.77, 0.24, 0.045]].map(([x, y, rad]) => [x * warps, y * H, rad * warps]);
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < warps; w++) {
      const x = w + 0.5;
      const y = (r + 0.5) / rowRatio;
      const i = r * warps + w;
      if (inCloud(x, y)) d.cells[i] = inCurl(x, y) ? MADDER : WHITE;
      else {
        let s = false;
        for (const [cx, cy, rad] of small) if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) s = true;
        if (s) d.cells[i] = Math.abs(y - 0.21 * H) < 0.012 * warps ? UMBER : OCHRE;
      }
    }
  return d;
}

/**
 * Brush stamp at a point in cell units (x in warps, y in rows, fractional).
 * `size` is the brush diameter in warp pitches (1 = one cell). The disc is
 * round in physical units (rows are cellAspect warps tall). The cell under
 * the point is always painted, so size 1 never misses.
 */
export function paintBrush(d: Drawing, x: number, y: number, size: number, color: number): number {
  const rad = Math.max(0.5, size / 2);
  const ry = rad / d.cellAspect;
  let changed = 0;
  const w0 = Math.max(0, Math.floor(x - rad)), w1 = Math.min(d.warps - 1, Math.floor(x + rad));
  const r0 = Math.max(0, Math.floor(y - ry)), r1 = Math.min(d.rows - 1, Math.floor(y + ry));
  const cw = Math.floor(x), cr = Math.floor(y);
  for (let r = r0; r <= r1; r++)
    for (let w = w0; w <= w1; w++) {
      const dx = w + 0.5 - x, dy = (r + 0.5 - y) * d.cellAspect;
      if (dx * dx + dy * dy > rad * rad && !(w === cw && r === cr)) continue;
      const i = r * d.warps + w;
      if (d.cells[i] !== color) {
        d.cells[i] = color;
        changed++;
      }
    }
  return changed;
}

/**
 * Stamp centres along a segment (cell units), spaced so consecutive discs
 * overlap: at most a quarter of the diameter (and a third of a cell) apart,
 * measured physically. Excludes the start point, includes the end.
 */
export function strokeStamps(x0: number, y0: number, x1: number, y1: number, size: number, cellAspect: number): [number, number][] {
  const dx = x1 - x0, dy = (y1 - y0) * cellAspect;
  const len = Math.hypot(dx, dy);
  const step = Math.min(1 / 3, Math.max(0.25, size / 4));
  const n = Math.max(1, Math.ceil(len / Math.max(step, 1e-6)));
  const out: [number, number][] = [];
  if (len === 0) return out;
  for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  return out;
}

/** Cells a flood fill from (w, r) would change: 1 in the mask, else 0. Count in `.count`. */
export function floodMask(d: Drawing, w: number, r: number, color: number): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(d.cells.length);
  if (w < 0 || r < 0 || w >= d.warps || r >= d.rows) return { mask, count: 0 };
  const start = r * d.warps + w;
  const from = d.cells[start];
  if (from === color) return { mask, count: 0 };
  const stack = [start];
  mask[start] = 1;
  let count = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const ww = i % d.warps;
    const next = [ww > 0 ? i - 1 : -1, ww + 1 < d.warps ? i + 1 : -1, i - d.warps, i + d.warps];
    for (const j of next) {
      if (j < 0 || j >= d.cells.length || mask[j] || d.cells[j] !== from) continue;
      mask[j] = 1;
      count++;
      stack.push(j);
    }
  }
  return { mask, count };
}

/**
 * Paint a stroke segment (cell units) with overlapping stamps. Where two
 * consecutive stamps land in diagonal cells, the corner cell is painted too,
 * so even a one-cell line stays 4-connected (one colour region).
 * `inside` filters stamps (e.g. those that cannot reach the grid).
 */
export function paintStroke(d: Drawing, x0: number, y0: number, x1: number, y1: number, size: number, color: number, inside: (x: number, y: number) => boolean = () => true): number {
  let n = 0;
  let pw = Math.floor(x0), pr = Math.floor(y0);
  for (const [x, y] of strokeStamps(x0, y0, x1, y1, size, d.cellAspect)) {
    const w = Math.floor(x), r = Math.floor(y);
    if (w !== pw && r !== pr && inside(w + 0.5, pr + 0.5)) n += paintBrush(d, w + 0.5, pr + 0.5, 1, color);
    if (inside(x, y)) n += paintBrush(d, x, y, size, color);
    pw = w;
    pr = r;
  }
  return n;
}
