/**
 * Weave State: the discrete "truth" of the cloth. Everything the renderer
 * shows must be derivable from this structure.
 *
 * Layout: row-major, row 0 is the BOTTOM of the cloth (the first weft woven),
 * index = row * warps + warp.
 */

export enum Technique {
  Flat = 0, // 平缂: plain one-colour weave (v1 docs wrongly called this 掼)
  Outline = 1, // 勾
  Qiang = 2, // 戗
  Joined = 3, // 搭梭 (slit closed by a shared warp)
}

/** Bit layout of `flags`. Also the G channel of the GPU state texture. */
export const FLAG_TECHNIQUE_MASK = 0b0000_0011;
export const FLAG_SLIT_LEFT = 0b0000_0100;
export const FLAG_SLIT_RIGHT = 0b0000_1000;
/** 搭梭: at this row the boundary on that side is closed by a shared warp. */
export const FLAG_JOIN_LEFT = 0b0001_0000;
export const FLAG_JOIN_RIGHT = 0b0010_0000;

/** One shuttle pass in one row: a run of cells of one colour, [start, end). */
export interface Segment {
  start: number;
  end: number;
  color: number;
}

export interface WeaveState {
  warps: number;
  rows: number;
  /** Physical cell height in units of warp pitch (1 / rowRatio). */
  cellAspect: number;
  /** Palette colours, sRGB 0..255, [r,g,b] per entry. */
  palette: Uint8Array;
  paletteSize: number;
  color: Uint8Array;
  flags: Uint8Array;
  /** CellState per cell (CONTRACT §5.1). A built cloth is all BEATEN. */
  cellState: Uint8Array;
  /** Index of the cell's segment within its row (for per-pass jitter). */
  segmentIndex: Uint16Array;
  /** Shuttles per row: segments[row].length. */
  segments: Segment[][];
}

export function createState(
  warps: number,
  rows: number,
  cellAspect: number,
  palette: Uint8Array,
  color: Uint8Array,
): WeaveState {
  const n = warps * rows;
  if (color.length !== n) throw new Error(`color length ${color.length} != ${n}`);
  return {
    warps,
    rows,
    cellAspect,
    palette,
    paletteSize: palette.length / 3,
    color,
    flags: new Uint8Array(n),
    cellState: new Uint8Array(n).fill(CELL_BEATEN),
    segmentIndex: new Uint16Array(n),
    segments: [],
  };
}

/** Cell states (CONTRACT §5.1): 未织 / 已引纬（松弛）/ 已压实. Mirrors CellState in src/contracts. */
export const CELL_UNWOVEN = 0;
export const CELL_LAID = 1;
export const CELL_BEATEN = 2;

export const idx = (s: { warps: number }, row: number, warp: number) => row * s.warps + warp;
