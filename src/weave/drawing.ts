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
  { hex: '#c8714f', zh: '橘红', en: 'persimmon (ground)' },
  { hex: '#f3eee2', zh: '月白', en: 'moon white' },
  { hex: '#e8b4ab', zh: '浅红', en: 'pale red' },
  { hex: '#c4495a', zh: '红', en: 'red' },
  { hex: '#86202f', zh: '深红', en: 'deep red' },
  { hex: '#1d1a1c', zh: '墨', en: 'ink' },
  { hex: '#2c4b78', zh: '靛蓝', en: 'indigo' },
  { hex: '#86a4c4', zh: '浅蓝', en: 'pale blue' },
  { hex: '#3d6a4a', zh: '绿', en: 'green' },
  { hex: '#a3bf7c', zh: '浅绿', en: 'pale green' },
  { hex: '#d8a23f', zh: '金', en: 'gold' },
  { hex: '#6a482e', zh: '褐', en: 'brown' },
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

/** Image draft (C1): area-resample to the grid, k-means in Lab to `n` threads. */
export function drawingFromImage(img: RGBAImage, warps: number, rows: number, n = MAX_PALETTE_SIZE, seed = 1, rowRatio = ROW_RATIO_DEFAULT): Drawing {
  const lab = resampleToLab(img, warps, rows);
  const q = kmeansLab(lab, Math.min(n, MAX_PALETTE_SIZE), seed);
  return { warps, rows, cellAspect: 1 / rowRatio, palette: q.palette, cells: q.indices, source: lab };
}

/**
 * The demo drawing (C9): a procedural ruyi-style cloud on the ground colour,
 * built from circles, a curl and a tapering tail. Flat colours only; the
 * techniques are added by the user. No copyrighted imagery.
 */
export function demoCloud(warps = 240, rows = 150, rowRatio = ROW_RATIO_DEFAULT): Drawing {
  const d = createDrawing(warps, rows, defaultPalette(), rowRatio);
  const H = rows / rowRatio; // physical height in warp pitches
  const WHITE = 1, RED = 3, BLUE = 7, INDIGO = 6;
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
      if (inCloud(x, y)) d.cells[i] = inCurl(x, y) ? RED : WHITE;
      else {
        let s = false;
        for (const [cx, cy, rad] of small) if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) s = true;
        if (s) d.cells[i] = Math.abs(y - 0.21 * H) < 0.012 * warps ? INDIGO : BLUE;
      }
    }
  return d;
}
