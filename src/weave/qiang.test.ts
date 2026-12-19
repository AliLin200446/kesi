import { describe, expect, it } from 'vitest';
import { applyQiang, type QiangMode, type QiangOptions } from './qiang';
import { computeSegments, detectSlits } from './plan';

// Draw top first; row 0 in storage is the bottom row.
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
const palette = new Float32Array([20, 0, 0, 40, 0, 0, 90, 0, 0]);
const options: QiangOptions = { mode: 'long', bandWidth: 12, toothLength: 3, maxDeltaE: 30 };
const stripes = Array(6).fill('AAAAAABBBBBB') as string[];
function labs(n: number, t: number): Float32Array {
  return Float32Array.from({ length: n * 3 }, (_, i) => i % 3 ? 0 : 20 + 20 * t);
}
function run(lines = stripes, t = 0.5, opt: Partial<QiangOptions> = {}, aspect = 1) {
  const color = grid(lines);
  return applyQiang(color, labs(color.length, t), palette, lines[0].length, lines.length, aspect, { ...options, ...opt });
}
const sum = (values: Uint8Array) => values.reduce((a, b) => a + b, 0);

describe('applyQiang', () => {
  it('off returns an owned identity copy and zero masks', () => {
    const input = grid(stripes);
    const result = applyQiang(input, labs(input.length, 0.5), palette, 12, 6, 1, { ...options, mode: 'off' });
    expect(result.color).toEqual(input);
    expect(result.color).not.toBe(input);
    expect(sum(result.qiang)).toBe(0);
    expect(sum(result.fallback)).toBe(0);
  });

  it('long has a six-warp period and advances the teeth one warp per bottom-up row', () => {
    // AAAAAABBBBBB -> three B then three A, with a one-warp row phase.
    const result = run();
    expect(picture(result.color, 12)).toEqual([
      'BBAAABBBAAAB',
      'BAAABBBAAABB',
      'AAABBBAAABBB',
      'AABBBAAABBBA',
      'ABBBAAABBBAA',
      'BBBAAABBBAAA',
    ]);
    expect(sum(result.qiang)).toBe(72);
    expect(sum(result.fallback)).toBe(0);
  });

  it('short has a three-warp period at the same toothLength', () => {
    expect(picture(run(stripes, 0.5, { mode: 'short' }).color, 12)).toEqual([
      'BABBABBABBAB', 'ABBABBABBABB', 'BBABBABBABBA',
      'BABBABBABBAB', 'ABBABBABBABB', 'BBABBABBABBA',
    ]);
  });

  it.each(['long', 'short', 'comb'] as QiangMode[])('%s preserves B coverage on complete periods', mode => {
    const period = mode === 'short' ? 3 : 6;
    // Two/six complete tiles in every row; incomplete crops have no ratio guarantee.
    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const result = run(stripes, t, { mode });
      for (let r = 0; r < 6; r++) {
        for (let x = 0; x < 12; x += period) {
          const count = sum(result.color.slice(r * 12 + x, r * 12 + x + period));
          expect(Math.abs(count / period - t)).toBeLessThanOrEqual(1 / period);
        }
      }
    }
  });

  it.each(['long', 'short'] as const)('%s has no slit at slitMinRun=3 in stable full-period bands', mode => {
    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const result = run(stripes, t, { mode });
      expect(sum(detectSlits(result.color, 12, 6, 3))).toBe(0);
    }
    // A two-row alignment is permitted. At t=1/6, B is one warp wide;
    // consecutive shifted B cells share an endpoint for two rows only.
    const oneTooth = run(stripes, 1 / 6, { mode: 'long' });
    expect(sum(detectSlits(oneTooth.color, 12, 6, 2))).toBeGreaterThan(0);
    expect(sum(detectSlits(oneTooth.color, 12, 6, 3))).toBe(0);
  });

  it('comb shrinks one fixed tooth bank 3,2,1 while the other grows 0,1,2', () => {
    // Each six-warp tile: BBB|AAA, BBA|BAA, BAA|BBA; then reset.
    const result = run(stripes, 0.5, { mode: 'comb' });
    expect(picture(result.color, 12)).toEqual([
      'BAABBABAABBA', 'BBABAABBABAA', 'BBBAAABBBAAA',
      'BAABBABAABBA', 'BBABAABBABAA', 'BBBAAABBBAAA',
    ]);
    for (const column of [0, 6]) {
      expect([0, 1, 2].map(r => sum(result.color.slice(r * 12 + column, r * 12 + column + 3)))).toEqual([3, 2, 1]);
      expect([0, 1, 2].map(r => sum(result.color.slice(r * 12 + column + 3, r * 12 + column + 6)))).toEqual([0, 1, 2]);
    }
  });

  it.each(['long', 'short', 'comb'] as const)('%s produces nonempty horizontal thread segments', mode => {
    const result = run(stripes, 0.5, { mode });
    const { segments } = computeSegments(result.color, 12, 6);
    segments.forEach((row, r) => {
      expect(row[0].start).toBe(0);
      expect(row[row.length - 1].end).toBe(12);
      row.forEach(segment => {
        expect(segment.end - segment.start).toBeGreaterThanOrEqual(1);
        expect([...result.color.slice(r * 12 + segment.start, r * 12 + segment.end)]
          .every(c => c === segment.color)).toBe(true);
      });
    });
  });

  it('only uses the local candidate pair and leaves cells outside the physical band unchanged', () => {
    // Band around x=5.5, radius 3: only x=3..8 are eligible.
    const input = grid(stripes);
    const result = run(stripes, 0.5, { bandWidth: 6 });
    for (let r = 0; r < 6; r++) for (let w = 0; w < 12; w++) {
      const i = r * 12 + w;
      expect(result.qiang[i]).toBe(w >= 3 && w <= 8 ? 1 : 0);
      if (result.qiang[i]) expect([0, 1]).toContain(result.color[i]);
      else expect(result.color[i]).toBe(input[i]);
    }
  });

  it('uses a strict CIE76 colour threshold; rejects distant and duplicate-Lab pairs', () => {
    expect(sum(run(stripes, 0.5, { maxDeltaE: 20 }).qiang)).toBe(0);
    expect(sum(run(stripes, 0.5, { maxDeltaE: 20.01 }).qiang)).toBe(72);
    expect(sum(run(Array(6).fill('AAAAAACCCCCC')).qiang)).toBe(0);
    const same = new Float32Array([20, 0, 0, 20, 0, 0]);
    expect(sum(applyQiang(grid(stripes), labs(72, 0.5), same, 12, 6, 1, options).qiang)).toBe(0);
  });

  it('projects in all Lab coordinates and clamps mixtures to the pair endpoints', () => {
    // A=(20,0,0), B=(20,6,8), midpoint=(20,3,4), Delta E=10.
    const p = new Float32Array([20, 0, 0, 20, 6, 8]);
    const lab = Float32Array.from({ length: 72 * 3 }, (_, i) => [20, 3, 4][i % 3]);
    const result = applyQiang(grid(stripes), lab, p, 12, 6, 1, { ...options, maxDeltaE: 10.1 });
    expect(result.color).toEqual(run().color);
    expect(sum(applyQiang(grid(stripes), lab, p, 12, 6, 1, { ...options, maxDeltaE: 10 }).qiang)).toBe(0);
    expect(sum(run(stripes, -1).color)).toBe(0);
    expect(sum(run(stripes, 2).color)).toBe(72);
  });

  it('scales vertical distances physically and includes the exact band boundary', () => {
    // Horizontal edge at y=1.5. With aspect=2, row distances are 3,1,1,3;
    // with aspect=4 they are 6,2,2,6. Radius 3 includes the first four.
    const lines = ['BBBBBB', 'BBBBBB', 'AAAAAA', 'AAAAAA'];
    const small = run(lines, 0.5, { bandWidth: 6 }, 2);
    const tall = run(lines, 0.5, { bandWidth: 6 }, 4);
    expect([...small.qiang]).toEqual(Array(24).fill(1));
    expect([...tall.qiang]).toEqual([...Array(6).fill(0), ...Array(12).fill(1), ...Array(6).fill(0)]);
    expect(tall.color.slice(0, 6)).toEqual(grid(['AAAAAA']));
    expect(tall.color.slice(18)).toEqual(grid(['BBBBBB']));
  });

  it('degrades narrow physical bands instead of inventing undersampled teeth', () => {
    // Six centres fit, but the physical band is still narrower than P=6.
    const result = run(stripes, 0.5, { bandWidth: 5.9 });
    expect(result.color).toEqual(grid(stripes));
    expect(sum(result.qiang)).toBe(0);
    expect(sum(result.fallback)).toBe(36);
    expect([...result.fallback.slice(0, 12)]).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
    // The original slit remains available for the ordinary join planner.
    expect(sum(detectSlits(result.color, 12, 6, 3))).toBe(6);
  });

  it('measures Euclidean distance to finite edge segments at corners', () => {
    // Top:    AAAAAA
    // Bottom: AAABBB
    // The corner is (2.5, 0.5). Top x=1 is sqrt(1.5^2+0.5^2)
    // away, OUTSIDE radius 1.5; bottom x=1 is exactly 1.5 away.
    const result = run(['AAAAAA', 'AAABBB'], 0.5,
      { mode: 'short', toothLength: 3, bandWidth: 3 });
    expect([...result.qiang]).toEqual([
      0, 1, 1, 1, 1, 1,
      0, 0, 1, 1, 1, 1,
    ]);
    expect(sum(result.fallback)).toBe(0);
  });

  it('also degrades same-pair spans clipped to less than a period by the cloth edge', () => {
    const result = run(['AABBB', 'AABBB', 'AABBB']);
    expect(result.color).toEqual(grid(['AABBB', 'AABBB', 'AABBB']));
    expect(sum(result.qiang)).toBe(0);
    expect(sum(result.fallback)).toBe(15);
  });

  it('resolves nearest-pair ties deterministically at multicolour junctions', () => {
    // A|B|C: no A->C replacement, even where the two physical bands overlap.
    // Junction pair changes and clipped seams need not be slit-free: those
    // remain ordinary boundaries, rather than suppressing detectSlits flags.
    const lines = Array(6).fill('AAAABBBBCCCC') as string[];
    const p = new Float32Array([20, 0, 0, 40, 0, 0, 60, 0, 0]);
    const input = grid(lines);
    const result = applyQiang(input, labs(72, 1), p, 12, 6, 1, options);
    expect(sum(result.qiang)).toBe(72);
    result.color.forEach((c, i) => expect(i % 12 < 6 ? [0, 1] : [1, 2]).toContain(c));
    // AB and BC are equally near the centre B in this single row.
    // Lower pair AB wins, leaving a 3-cell AB span and a 2-cell fallback BC span.
    const tie = applyQiang(grid(['AABCC']), labs(5, 0.5), p, 5, 1, 1, { ...options, mode: 'short' });
    expect([...tie.qiang]).toEqual([1, 1, 1, 0, 0]);
    expect([...tie.fallback]).toEqual([0, 0, 0, 1, 1]);
    expect(applyQiang(input, labs(72, 1), p, 12, 6, 1, options)).toEqual(result);
  });

  it('documents residual seams at clipped bands instead of promising impossible global coverage', () => {
    // AAAAAA|BBBBBB at t=1: all six band cells become B, so the left
    // band seam is a real persistent slit. The full-period INTERIOR has
    // no slit. This also explains why endpoint ratios cannot imply a
    // global no-slit guarantee at the untouched exterior.
    const result = run(stripes, 1, { bandWidth: 6 });
    const slits = detectSlits(result.color, 12, 6, 3);
    expect(sum(slits)).toBe(6);
    for (let r = 0; r < 6; r++) {
      expect(slits[r * 11 + 2]).toBe(1);
      expect(sum(slits.slice(r * 11 + 3, r * 11 + 8))).toBe(0);
    }
  });

  it('is deterministic and does not mutate any input buffer', () => {
    const color = grid(stripes), lab = labs(72, 0.5), p = palette.slice();
    const before = [color.slice(), lab.slice(), p.slice()];
    const first = applyQiang(color, lab, p, 12, 6, 1, options);
    expect(applyQiang(color, lab, p, 12, 6, 1, options)).toEqual(first);
    expect([color, lab, p]).toEqual(before);
  });

  it('handles one colour, one row, one column, empty grids, and sub-warp tooth lengths', () => {
    expect(sum(run(['AAAAAA']).qiang)).toBe(0);
    expect(sum(run(['AAAAAABBBBBB']).qiang)).toBe(12);
    const column = run(['B', 'B', 'A', 'A']);
    expect(sum(column.qiang)).toBe(0);
    expect(sum(column.fallback)).toBe(4);
    expect(applyQiang(new Uint8Array(), new Float32Array(), palette, 0, 0, 1, options).color.length).toBe(0);
    expect(sum(detectSlits(run(stripes, 0.5, { mode: 'short', toothLength: 0.1 }).color, 12, 6, 3))).toBe(0);
    expect(sum(run(stripes, 0.5, { toothLength: 1e100 }).fallback)).toBe(72);
  });

  it('supports 32 colours without confusing indices with technique bits', () => {
    const p = Float32Array.from({ length: 96 }, (_, i) => i % 3 ? 0 : i);
    const input = Uint8Array.from({ length: 12 }, (_, w) => w < 6 ? 30 : 31);
    const lab = Float32Array.from({ length: 36 }, (_, i) => i % 3 ? 0 : 91.5);
    const result = applyQiang(input, lab, p, 12, 1, 1, options);
    expect([...result.color]).toEqual([31, 31, 31, 30, 30, 30, 31, 31, 31, 30, 30, 30]);
  });

  it('keeps the row phase beyond row 255 and supports extreme cell aspects', () => {
    // A six-warp band repeated up to the existing 300-row grid limit.
    const result = run(Array(300).fill('AAABBB'));
    expect(result.color.slice(256 * 6, 257 * 6)).toEqual(grid(['BAAABB']));
    expect(sum(detectSlits(result.color, 6, 300, 3))).toBe(0);
    const horizontal = ['BBBBBB', 'AAAAAA'];
    expect(sum(run(horizontal, 0.5, {}, 1e-6).qiang)).toBe(12);
    expect(sum(run(horizontal, 0.5, {}, 1e6).qiang)).toBe(0);
  });

  it('rejects invalid shapes, indices, nonfinite Lab values and physical options', () => {
    expect(() => applyQiang(grid(stripes), labs(71, 0.5), palette, 12, 6, 1, options)).toThrow(RangeError);
    expect(() => run(stripes, 0.5, {}, 0)).toThrow(RangeError);
    expect(() => run(stripes, NaN)).toThrow(RangeError);
    expect(() => run(stripes, 0.5, { bandWidth: -1 })).toThrow(RangeError);
    expect(() => run(stripes, 0.5, { toothLength: 0 })).toThrow(RangeError);
    expect(() => applyQiang(new Uint8Array([255]), labs(1, 0.5), palette, 1, 1, 1, options)).toThrow(RangeError);
  });
});
