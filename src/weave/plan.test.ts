import { describe, expect, it } from 'vitest';
import { computeSegments, detectSlits } from './plan';
import { gridSize } from './resample';

/**
 * Grids are written top row first (as you would draw them) and flipped so
 * that row 0 is the bottom, matching the state layout.
 */
function grid(lines: string[]): { color: number[]; warps: number; rows: number } {
  const rows = lines.length;
  const warps = lines[0].length;
  const color: number[] = [];
  for (let r = 0; r < rows; r++) {
    const line = lines[rows - 1 - r];
    for (let w = 0; w < warps; w++) color.push(line.charCodeAt(w) - 65);
  }
  return { color, warps, rows };
}

/** Render the slit mask back as strings, top row first: '|' marks a slit gap. */
function slitPicture(slit: Uint8Array, warps: number, rows: number): string[] {
  const gaps = warps - 1;
  const out: string[] = [];
  for (let r = rows - 1; r >= 0; r--) {
    let s = '';
    for (let w = 0; w < gaps; w++) s += slit[r * gaps + w] ? '|' : '.';
    out.push(s);
  }
  return out;
}

describe('detectSlits', () => {
  it('a vertical boundary running 4 rows is a slit when minRun = 3', () => {
    const g = grid(['AABB', 'AABB', 'AABB', 'AABB']);
    const slit = detectSlits(g.color, g.warps, g.rows, 3);
    // gaps: 0|1, 1|2, 2|3  -> only gap 1 is a boundary.
    expect(slitPicture(slit, g.warps, g.rows)).toEqual(['.|.', '.|.', '.|.', '.|.']);
  });

  it('the same boundary is not a slit when minRun = 5 (run of 4 is too short)', () => {
    const g = grid(['AABB', 'AABB', 'AABB', 'AABB']);
    const slit = detectSlits(g.color, g.warps, g.rows, 5);
    expect(Array.from(slit).every((v) => v === 0)).toBe(true);
  });

  it('a horizontal boundary never makes a slit', () => {
    const g = grid(['BBBB', 'BBBB', 'AAAA', 'AAAA']);
    const slit = detectSlits(g.color, g.warps, g.rows, 1);
    expect(Array.from(slit).every((v) => v === 0)).toBe(true);
  });

  it('a one-step staircase diagonal shifts gap every row: no slit at minRun 2', () => {
    const g = grid(['AAAB', 'AABB', 'ABBB']);
    // boundaries: top row gap 2, middle gap 1, bottom gap 0. Each run = 1.
    expect(Array.from(detectSlits(g.color, g.warps, g.rows, 2)).every((v) => v === 0)).toBe(true);
    // At minRun 1 every boundary counts.
    expect(slitPicture(detectSlits(g.color, g.warps, g.rows, 1), g.warps, g.rows)).toEqual([
      '..|',
      '.|.',
      '|..',
    ]);
  });

  it('a two-step staircase keeps each gap for 2 rows: slits at minRun 2', () => {
    const g = grid(['AAB', 'AAB', 'ABB', 'ABB']);
    expect(slitPicture(detectSlits(g.color, g.warps, g.rows, 2), g.warps, g.rows)).toEqual([
      '.|',
      '.|',
      '|.',
      '|.',
    ]);
  });

  it('a run broken in the middle counts as two separate runs', () => {
    // Gap 1 is a boundary in rows (top first) 0,1 then not in row 2, then 3,4.
    const g = grid(['AAB', 'AAB', 'AAA', 'AAB', 'AAB']);
    expect(Array.from(detectSlits(g.color, g.warps, g.rows, 3)).every((v) => v === 0)).toBe(true);
    expect(slitPicture(detectSlits(g.color, g.warps, g.rows, 2), g.warps, g.rows)).toEqual([
      '.|',
      '.|',
      '..',
      '.|',
      '.|',
    ]);
  });

  it('a boundary between two different colour pairs is still one boundary run', () => {
    // Colours change on both sides between rows, but gap 0 stays a boundary.
    const g = grid(['CD', 'CD', 'AB', 'AB']);
    expect(slitPicture(detectSlits(g.color, g.warps, g.rows, 4), g.warps, g.rows)).toEqual([
      '|',
      '|',
      '|',
      '|',
    ]);
  });

  it('a narrow stem one warp wide has slits on both sides', () => {
    const g = grid(['ABA', 'ABA', 'ABA']);
    expect(slitPicture(detectSlits(g.color, g.warps, g.rows, 3), g.warps, g.rows)).toEqual([
      '||',
      '||',
      '||',
    ]);
  });
});

describe('computeSegments', () => {
  it('counts one shuttle per colour run in each row', () => {
    const h = grid(['ABAA', 'AAAA', 'ABBC']);
    const { segments, segmentIndex } = computeSegments(h.color, h.warps, h.rows);
    // Bottom row first.
    expect(segments.map((r) => r.length)).toEqual([3, 1, 3]);
    expect(segments[0]).toEqual([
      { start: 0, end: 1, color: 0 },
      { start: 1, end: 3, color: 1 },
      { start: 3, end: 4, color: 2 },
    ]);
    expect(Array.from(segmentIndex.slice(0, 4))).toEqual([0, 1, 1, 2]);
  });

  it('the same colour on both sides of another is two separate shuttles', () => {
    const h = grid(['ABA']);
    const { segments } = computeSegments(h.color, h.warps, h.rows);
    expect(segments[0].length).toBe(3);
  });
});

describe('gridSize', () => {
  it('follows rows = warps × aspect × ratio', () => {
    expect(gridSize(1000, 500, 400, 0.62, 480, 300)).toEqual({ warps: 400, rows: 124 });
  });
  it('shrinks warps rather than cropping when rows would exceed the limit', () => {
    const g = gridSize(500, 1000, 480, 0.62, 480, 300);
    expect(g.rows).toBeLessThanOrEqual(300);
    expect(g.rows / g.warps).toBeCloseTo(2 * 0.62, 1);
  });
});
