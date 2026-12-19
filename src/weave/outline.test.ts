import { describe, expect, it } from 'vitest';
import { applyOutline, type OutlineOptions } from './outline';

// Draw top first; store bottom first. A is the darkest thread, index 0.
const palette = new Float32Array([10, 0, 0, 40, 0, 0, 70, 0, 0, 80, 0, 0]);
const options: OutlineOptions = { enabled: true, width: 1, minDeltaE: 30 };
function grid(lines: string[]): Uint8Array {
  return Uint8Array.from([...lines].reverse().join(''), c => c.charCodeAt(0) - 65);
}
function picture(data: Uint8Array, w: number): string[] {
  const lines: string[] = [];
  for (let i = 0; i < data.length; i += w) {
    lines.unshift(Array.from(data.slice(i, i + w), c => String.fromCharCode(65 + c)).join(''));
  }
  return lines;
}
function run(lines: string[], opt: Partial<OutlineOptions> = {}) {
  return applyOutline(grid(lines), palette, lines[0].length, lines.length, { ...options, ...opt });
}

describe('applyOutline', () => {
  it('disabled is an owned identity copy with a zero mask', () => {
    const input = grid(['BBCC', 'BBCC']);
    const result = applyOutline(input, palette, 4, 2, { ...options, enabled: false });
    expect(result.color).toEqual(input);
    expect(result.color).not.toBe(input);
    expect([...result.outline]).toEqual(Array(8).fill(0));
  });

  it.each([1, 2] as const)('paints %i warps inward on either darker side at inclusive Delta E', width => {
    // B|C has Delta E 30 exactly. Both orientations must stroke B.
    // Separate one-row grids avoid introducing an unrelated horizontal edge.
    const left = run(['BBBCCC'], { width });
    const right = run(['CCCBBB'], { width });
    expect(picture(left.color, 6)).toEqual(width === 1 ? ['BBACCC'] : ['BAACCC']);
    expect(picture(right.color, 6)).toEqual(width === 1 ? ['CCCABB'] : ['CCCAAB']);
    expect([...left.outline, ...right.outline].reduce((a, b) => a + b)).toBe(2 * width);
  });

  it('horizontal edges paint only one row, even with width 2', () => {
    // Row 0 (bottom) is unchanged; row 1 is the dark side of B|C.
    const result = run(['CCCC', 'CCCC', 'BBBB', 'BBBB'], { width: 2 });
    expect(picture(result.color, 4)).toEqual(['CCCC', 'CCCC', 'AAAA', 'BBBB']);
    expect([...result.outline]).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(picture(run(['BBBB', 'BBBB', 'CCCC', 'CCCC']).color, 4)).toEqual(['BBBB', 'AAAA', 'CCCC', 'CCCC']);
  });

  it('ignores weak edges and equal-colour neighbours', () => {
    expect(picture(run(['CCDD', 'CCDD']).color, 4)).toEqual(['CCDD', 'CCDD']);
    expect([...run(['BBBB'], { minDeltaE: 0 }).outline]).toEqual([0, 0, 0, 0]);
    expect([...run(['BBCC'], { minDeltaE: 30.01 }).outline]).toEqual([0, 0, 0, 0]);
  });

  it('measures all three Lab coordinates, not just lightness', () => {
    const p = new Float32Array([0, 0, 0, 50, 0, 0, 50, 3, 4]);
    const result = applyOutline(grid(['BC']), p, 2, 1, { ...options, minDeltaE: 5 });
    expect(picture(result.color, 2)).toEqual(['AC']);
    // Equal L: the lower palette index wins, regardless of spatial order.
    expect(picture(applyOutline(grid(['CB']), p, 2, 1, { ...options, minDeltaE: 5 }).color, 2)).toEqual(['CA']);
  });

  it('marks only the edge of a pre-existing darkest region', () => {
    const result = run(['AAAACC', 'AAAACC'], { width: 2 });
    expect(picture(result.color, 6)).toEqual(['AAAACC', 'AAAACC']);
    expect([...result.outline]).toEqual([0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0]);
  });

  it('does not cross another original colour or wrap around a row', () => {
    // D|B|C: the one-warp B island cannot support a two-warp stroke.
    expect(picture(run(['DDDBCC'], { width: 2 }).color, 6)).toEqual(['DDDACC']);
    expect(picture(run(['BCCC', 'CCCB'], { width: 2 }).color, 4)).toEqual(['ACCC', 'CCCA']);
  });

  it('uses original boundaries, with no stroke feedback or input mutation', () => {
    const input = grid(['BBBCCC', 'BBBCCC']);
    const saved = input.slice(), savedPalette = palette.slice();
    const first = applyOutline(input, palette, 6, 2, options);
    expect(applyOutline(input, palette, 6, 2, options)).toEqual(first);
    expect(input).toEqual(saved);
    expect(palette).toEqual(savedPalette);
    expect(picture(first.color, 6)).toEqual(['BBACCC', 'BBACCC']);
  });

  it('handles one colour, one cell, one column, and empty grids', () => {
    expect([...run(['A']).outline]).toEqual([0]);
    expect(picture(run(['C', 'B', 'B']).color, 1)).toEqual(['C', 'A', 'B']);
    expect(applyOutline(new Uint8Array(), palette, 0, 0, options).outline.length).toBe(0);
  });

  it('supports a 32-colour palette', () => {
    const p = Float32Array.from({ length: 96 }, (_, i) => i % 3 ? 0 : i);
    const result = applyOutline(new Uint8Array([30, 31]), p, 2, 1, { ...options, minDeltaE: 3 });
    expect([...result.color]).toEqual([0, 31]);
  });

  it('rejects malformed grids, palettes, and options', () => {
    expect(() => applyOutline(grid(['BC']), palette, 3, 1, options)).toThrow(RangeError);
    expect(() => applyOutline(grid(['BC']), new Float32Array([0, 0, 0]), 2, 1, options)).toThrow(RangeError);
    expect(() => run(['BC'], { minDeltaE: NaN })).toThrow(RangeError);
    expect(() => run(['BC'], { width: 3 as 1 })).toThrow(RangeError);
  });
});
