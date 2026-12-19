import { describe, expect, it } from 'vitest';
import { applyJoinFlags, applyJoins, applySlitFlags, detectSlits } from './plan';
import { createState, FLAG_JOIN_LEFT, FLAG_JOIN_RIGHT, FLAG_SLIT_LEFT, FLAG_TECHNIQUE_MASK, Technique } from './state';

/** A 2-warp column split A|B over `rows` rows: one gap, slit all the way. */
function column(rows: number) {
  const color = new Uint8Array(rows * 2);
  for (let r = 0; r < rows; r++) color[r * 2 + 1] = 1;
  return { color, warps: 2, rows };
}

const rowsOf = (m: Uint8Array) => Array.from(m).flatMap((v, r) => (v ? [r] : []));

/** Lengths of runs of 1s in a single-gap mask, bottom to top. */
function runs(m: Uint8Array): number[] {
  const out: number[] = [];
  let n = 0;
  for (let i = 0; i <= m.length; i++) {
    if (i < m.length && m[i]) n++;
    else if (n) {
      out.push(n);
      n = 0;
    }
  }
  return out;
}

describe('applyJoins', () => {
  it('off: leaves slits untouched', () => {
    const g = column(10);
    const slit = detectSlits(g.color, g.warps, g.rows, 3);
    const r = applyJoins(slit, g.warps, g.rows, { mode: 'off', interval: 4, maxSlitLength: 6 });
    expect(Array.from(r.slit)).toEqual(Array.from(slit));
    expect(rowsOf(r.join)).toEqual([]);
  });

  it('all, interval 4, a 10-row slit: joins at rows 4 and 8, pieces 4 + 3 + 1', () => {
    const g = column(10);
    const slit = detectSlits(g.color, g.warps, g.rows, 3);
    const r = applyJoins(slit, g.warps, g.rows, { mode: 'all', interval: 4, maxSlitLength: 6 });
    expect(rowsOf(r.join)).toEqual([4, 8]);
    expect(runs(r.slit)).toEqual([4, 3, 1]);
  });

  it('a slit no longer than the interval gets no join', () => {
    const g = column(4);
    const slit = detectSlits(g.color, g.warps, g.rows, 3);
    const r = applyJoins(slit, g.warps, g.rows, { mode: 'all', interval: 4, maxSlitLength: 0 });
    expect(rowsOf(r.join)).toEqual([]);
  });

  it('threshold: only slits longer than maxSlitLength are joined', () => {
    // Gap 0 open for 10 rows, gap 1 for 5 rows (3 warps, A|B|C then A|B|B).
    const rows = 10;
    const color = new Uint8Array(rows * 3);
    for (let r = 0; r < rows; r++) {
      color[r * 3 + 1] = 1;
      color[r * 3 + 2] = r < 5 ? 2 : 1;
    }
    const slit = detectSlits(color, 3, rows, 3);
    const r = applyJoins(slit, 3, rows, { mode: 'threshold', interval: 3, maxSlitLength: 6 });
    const gap0 = Uint8Array.from({ length: rows }, (_, i) => r.join[i * 2]);
    const gap1 = Uint8Array.from({ length: rows }, (_, i) => r.join[i * 2 + 1]);
    expect(rowsOf(gap0)).toEqual([3, 6, 9]);
    expect(rowsOf(gap1)).toEqual([]);
  });

  it('join flags: both cells beside a join get the bit and the Joined technique; slit bits cleared', () => {
    const g = column(10);
    const s = createState(g.warps, g.rows, 1, new Uint8Array(6), g.color);
    const r = applyJoins(detectSlits(g.color, g.warps, g.rows, 3), g.warps, g.rows, {
      mode: 'all',
      interval: 4,
      maxSlitLength: 0,
    });
    applySlitFlags(s, r.slit);
    applyJoinFlags(s, r.join);
    const L = s.flags[4 * 2];
    const R = s.flags[4 * 2 + 1];
    expect(L & FLAG_JOIN_RIGHT).toBeTruthy();
    expect(R & FLAG_JOIN_LEFT).toBeTruthy();
    expect(R & FLAG_SLIT_LEFT).toBe(0);
    expect(L & FLAG_TECHNIQUE_MASK).toBe(Technique.Joined);
    expect(s.flags[3 * 2 + 1] & FLAG_SLIT_LEFT).toBeTruthy();
  });
});
