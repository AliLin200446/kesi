/**
 * KESI data contract — the code-level source of truth (SPEC C11).
 * docs/CONTRACT.md explains these types; if the two disagree, this file
 * wins and the doc must be fixed. Version: 2.0.2.
 *
 * Conventions: grids are row-major with row 0 at the BOTTOM,
 * index = row * warps + warp. Vertical gaps: index = row * (warps - 1) + gap,
 * gap g lies between warps g and g + 1. Colours are palette indices.
 */

export const CONTRACT_VERSION = '2.0.2';

// ---- §3.1 Drawing ----

export interface Drawing {
  warps: number; // 2..480
  rows: number; // 1..300
  cellAspect: number; // = 1 / rowRatio
  /** sRGB bytes, 3 per entry, N <= 32. Slot 0 is the ground colour. */
  palette: Uint8Array;
  cells: Uint8Array;
  /** Optional per-cell Lab before quantisation (image drafts only). */
  source?: Float32Array;
}

// ---- §3.2 Regions and boundaries ----

export interface Region {
  id: number;
  color: number;
  cellCount: number;
  /** [w0, r0, w1, r1], end-exclusive. */
  bbox: [number, number, number, number];
}

export interface Boundary {
  id: number;
  /** Region ids, a < b. One Boundary per adjacent region pair. */
  a: number;
  b: number;
  /** Vertical edges, each row * (warps - 1) + gap. */
  vEdges: Uint32Array;
  /** Horizontal edges, each row * warps + warp: between (row, warp) and (row + 1, warp). */
  hEdges: Uint32Array;
}

export interface Regions {
  regionId: Uint32Array;
  regions: Region[];
  boundaries: Boundary[];
}

// ---- §3.3 Technique assignments ----

export type QiangSub = 'changduan' | 'mushu' | 'fengwei' | 'baoxin' | 'xushi' | 'hehua';

export type RegionTechnique =
  | { kind: 'flat' }
  | {
      kind: 'guan';
      /** 2..5 colours, outside -> inside. */
      colors: number[];
      /** Warp pitches per step (expert mode). */
      stepWidth: number;
      from: number[] | 'all';
      /** Direction bias, default [0, 0] (expert mode; TODO: verify). */
      bias?: [number, number];
    }
  | { kind: 'jie'; color: number; bandWidth: number; rings?: number } // TODO: verify
  | { kind: 'qiang'; sub: 'baoxin'; edgeColor: number; coreColor: number; depth: number; tooth: number };

export type BoundaryTechnique =
  | { kind: 'outline'; color?: number; width: 1 | 2; side?: 'darker' | 'a' | 'b' }
  | {
      kind: 'qiang';
      sub: Exclude<QiangSub, 'baoxin'>;
      bandWidth: number;
      tooth: number;
      params?: Record<string, number>;
    };

export type EdgeHandling = { kind: 'slit' } | { kind: 'join'; interval: number; minLength?: number };

export interface Assignments {
  regions: Map<number, RegionTechnique>;
  boundaries: Map<number, BoundaryTechnique[]>;
  /** Per-boundary override of the global slit / join switch. */
  edges: Map<number, EdgeHandling>;
  defaultEdge: EdgeHandling;
  seed: number;
}

// ---- §5.1 Cell state ----

export const CellState = { UNWOVEN: 0, LAID: 1, BEATEN: 2 } as const;
export type CellState = (typeof CellState)[keyof typeof CellState];

// ---- §4.3–4.5 Runs, tails, stats ----

export interface ThreadRun {
  id: number;
  color: number;
  regionId: number;
  r0: number;
  r1: number;
  segs: Uint32Array;
}

export interface Tail {
  runId: number;
  end: 'start' | 'end';
  row: number;
  warp: number;
  color: number;
  seed: number;
}

export interface WeaveStats {
  picks: number;
  slits: number;
  slitCells: number;
  longestSlit: number;
  joins: number;
  designRows: number;
  segments: number;
  runs: number;
  shuttles: number;
  tails: number;
  colours: number;
  qiangCells: number;
  qiangFallbackCells: number;
  outlineCells: number;
  guanCells: number;
  jieCells: number;
  picksPerRow: Uint16Array;
}

// ---- §6 Schedule ----

export interface Schedule {
  mode: 'regions' | 'rows';
  stepCount: number;
  groupStart: Uint32Array;
  groupSegs: Uint32Array;
  order: Uint32Array;
  deps: { start: Uint32Array; ids: Uint32Array };
}

// ---- §7 Events ----

export type WeaveEventKind =
  | 'run-start'
  | 'run-end'
  | 'turn-slit'
  | 'slit-long'
  | 'join'
  | 'qiang'
  | 'outline'
  | 'guan-step'
  | 'jie'
  | 'wait-below';

export interface WeaveEvent {
  step: number;
  row: number;
  pick?: 0 | 1;
  kind: WeaveEventKind;
  warp: number;
  runId?: number;
  regionId?: number;
  data?: Record<string, number | string>;
}

// ---- §8 Preview ----

/** A technique as shown on one 九宫格 card. */
export type GridTechnique =
  | { kind: 'outline' }
  | { kind: 'guan' }
  | { kind: 'jie' }
  | { kind: 'qiang'; sub: QiangSub };

export interface PreviewResult {
  warps: number;
  rows: number;
  cellAspect: number;
  palette: Uint8Array;
  cells: Uint8Array;
  /** True when the rule is not implemented yet and the preview shows flat weave. */
  placeholder: boolean;
}
