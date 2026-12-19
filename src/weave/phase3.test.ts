/**
 * Phase 3 rules on hand-computed grids. Grids are written TOP row first;
 * row 0 is the bottom. Palette indices are digits.
 */
import { describe, expect, it } from 'vitest';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { createDrawing } from './drawing';
import { applyGuan, distanceToBoundaries, guanDefaultColors } from './guan';
import { applyBoundaryQiang, qiangLengths } from './qiang-boundary';
import { computeRegions } from './regions';
import { paletteToLab } from './techniques';

function grid(...top: string[]) {
  const rows = top.length;
  const warps = top[0].length;
  const cells = new Uint8Array(warps * rows);
  top.forEach((s, k) => [...s].forEach((ch, w) => (cells[(rows - 1 - k) * warps + w] = +ch)));
  return { warps, rows, cells };
}
const ascii = (cells: Uint8Array, warps: number, rows: number) =>
  Array.from({ length: rows }, (_, k) => [...cells.subarray((rows - 1 - k) * warps, (rows - k) * warps)].join(''));

describe('掼 guan', () => {
  it('distance is measured from the boundary edge, a row is cellAspect pitches tall', () => {
    const g = grid('0111111'); // one row; region 1 has its boundary on the left
    const reg = computeRegions(g.cells, 7, 1);
    const d = distanceToBoundaries(reg, 7, 1, 1.6, 1, 'all');
    expect([...d.subarray(1)]).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5]);
    const v = computeRegions(grid('1', '1', '1', '0').cells, 1, 4); // a column, boundary below
    const dv = distanceToBoundaries(v, 1, 4, 2, 1, 'all');
    expect([...dv.subarray(1)]).toEqual([1, 3, 5]);
  });

  it('levels k·w ≤ d < (k+1)·w, innermost runs to the centre', () => {
    const g = grid('0111111');
    const reg = computeRegions(g.cells, 7, 1);
    const out = g.cells.slice();
    applyGuan(out, reg, 7, 1, 1.6, 1, { kind: 'guan', colors: [7, 8, 9], stepWidth: 2, from: 'all' });
    // d = .5 1.5 | 2.5 3.5 | 4.5 5.5 → levels 0 0 1 1 2 2
    expect(ascii(out, 7, 1)).toEqual(['0778899']);
  });

  it('only the chosen boundaries count; a region touching none takes the innermost colour', () => {
    const g = grid('0112'); // region 1 between 0 and 2; boundaries 0|1 (id 0) and 1|2 (id 1)
    const reg = computeRegions(g.cells, 4, 1);
    const out = g.cells.slice();
    applyGuan(out, reg, 4, 1, 1.6, 1, { kind: 'guan', colors: [7, 8], stepWidth: 1, from: [1] });
    expect(ascii(out, 4, 1)).toEqual(['0872']); // distance from the right edge only
    const whole = computeRegions(new Uint8Array(3).fill(4), 3, 1);
    const w = new Uint8Array(3).fill(4);
    applyGuan(w, whole, 3, 1, 1.6, 0, { kind: 'guan', colors: [7, 8], stepWidth: 1, from: 'all' });
    expect([...w]).toEqual([8, 8, 8]);
  });

  it('default colours step through the palette from outside to inside', () => {
    // greys: 0 black, 1 dark, 2 mid, 3 light, 4 white
    const pal = Uint8Array.of(0, 0, 0, 60, 60, 60, 120, 120, 120, 185, 185, 185, 255, 255, 255);
    // L*: 0, 25.0, 50.4, 75.0, 100. Targets at L 33 and 67 → greys 1 and 3.
    expect(guanDefaultColors(paletteToLab(pal), 0, 4, 3)).toEqual([1, 3, 4]);
    // Targets at L 20, 40, 60, 80 → 1, 2, 2, 3: the repeat is dropped.
    expect(guanDefaultColors(paletteToLab(pal), 0, 4, 5)).toEqual([1, 2, 3, 4]);
  });
});

describe('戗 qiang on a boundary', () => {
  const L = (c: number) => (c === 1 ? 20 : 90); // colour 1 darker than 0
  // 10 warps, boundary at gap 4 (between warp 4 and 5) on every row: 0 left, 1 right.
  const g = grid(...Array(4).fill('0000011111'));
  const reg = computeRegions(g.cells, 10, 4);

  it('长短戗: long = band/2, short = tooth; rows cycle P→Q long, Q→P short, P→Q short, Q→P long', () => {
    expect(qiangLengths({ kind: 'qiang', sub: 'changduan', bandWidth: 6, tooth: 2 })).toMatchObject({ long: 3, short: 2 });
    const out = g.cells.slice();
    const o = applyBoundaryQiang(g.cells, out, reg, 10, 4, L, 0, { kind: 'qiang', sub: 'changduan', bandWidth: 6, tooth: 2 }, 1);
    // rows from the bottom: 0 → 0s 3 into 1s; 1 → 1s 2 into 0s; 2 → 0s 2 into 1s; 3 → 1s 3 into 0s
    expect(ascii(out, 10, 4)).toEqual(['0011111111', '0000000111', '0001111111', '0000000011']);
    expect(o).toEqual({ cells: 10, fallback: 0 });
  });

  it('木梳戗: every pitch rows, darker side into lighter, equal teeth', () => {
    const out = g.cells.slice();
    applyBoundaryQiang(g.cells, out, reg, 10, 4, L, 0, { kind: 'qiang', sub: 'mushu', bandWidth: 6, tooth: 2, params: { pitch: 2 } }, 1);
    expect(ascii(out, 10, 4)).toEqual(['0000011111', '0001111111', '0000011111', '0001111111']);
  });

  it('凤尾戗: a stroke tapers from its middle row; deterministic for a seed', () => {
    const wide = grid(...Array(3).fill('0'.repeat(20) + '1'.repeat(20)));
    const rw = computeRegions(wide.cells, 40, 3);
    const t = { kind: 'qiang' as const, sub: 'fengwei' as const, bandWidth: 6, tooth: 2, params: { density: 1, rootRows: 3 } };
    const a = wide.cells.slice();
    applyBoundaryQiang(wide.cells, a, rw, 40, 3, L, 0, t, 5);
    const b = wide.cells.slice();
    applyBoundaryQiang(wide.cells, b, rw, 40, 3, L, 0, t, 5);
    expect(a).toEqual(b);
    // One root (rows 0–2), P→Q: length per row = len·(1 − |dr|/2) → middle row longest.
    const len = (r: number) => [...a.subarray(r * 40 + 20, r * 40 + 40)].filter((c) => c === 0).length;
    const { min, max } = qiangLengths(t);
    expect(len(1)).toBeGreaterThanOrEqual(min);
    expect(len(1)).toBeLessThanOrEqual(max);
    expect(len(0)).toBe(Math.round(len(1) / 2));
    expect(len(2)).toBe(len(0));
  });

  it('a tooth never crosses its target region; a 1-cell target is fallback', () => {
    const n = grid('0012'); // region 1 is one cell wide between 0 and 2
    const rn = computeRegions(n.cells, 4, 1);
    const out = n.cells.slice();
    const o = applyBoundaryQiang(n.cells, out, rn, 4, 1, L, 0, { kind: 'qiang', sub: 'changduan', bandWidth: 8, tooth: 4 }, 1);
    expect(ascii(out, 4, 1)).toEqual(['0012']);
    expect(o.fallback).toBe(1);
  });
});

describe('short slits (SPEC §6.3)', () => {
  it('a staircase gives one-row slits; all are physical, slitMinRun only filters the count', () => {
    const d = createDrawing(4, 4);
    d.cells.set(grid('0001', '0011', '0111', '1111').cells.map((c) => c)); // staircase, top row first
    const b1 = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    expect(b1.counts.slitCells).toBe(3);
    expect(b1.counts.slits).toBe(3);
    expect(b1.counts.longestSlit).toBe(1);
    const b2 = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 2 });
    expect(b2.counts.slits).toBe(0); // not counted...
    expect(b2.counts.slitCells).toBe(3); // ...but still there
    expect([...b2.slit].filter(Boolean).length).toBe(3); // and still flagged for the renderer
  });

  it('戗 breaks one long slit into many short ones (SPEC §6.8)', () => {
    const d = createDrawing(12, 8);
    d.cells.set(grid(...Array(8).fill('000000111111')).cells);
    const flat = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 1 });
    expect(flat.counts.slits).toBe(1);
    expect(flat.counts.longestSlit).toBe(8);
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'changduan', bandWidth: 6, tooth: 2 }]);
    const q = buildFromDrawing(d, a, { slitMinRun: 1 });
    expect(q.counts.slits).toBeGreaterThan(flat.counts.slits);
    expect(q.counts.longestSlit).toBeLessThan(8);
    expect(q.counts.qiangCells).toBeGreaterThan(0);
  });

  it('a join override on a 戗 boundary also covers the slits at tooth tips', () => {
    const d = createDrawing(12, 8);
    d.cells.set(grid(...Array(8).fill('000000111111')).cells);
    const a = emptyAssignments();
    // pitch 1: a tooth on every row, so the only slit is the 8-row one at the
    // tooth tips (gap 7), inside the lighter region: no original boundary there.
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'mushu', bandWidth: 6, tooth: 2, params: { pitch: 1 } }]);
    const slitOnly = buildFromDrawing(d, a, { slitMinRun: 1 });
    expect(slitOnly.counts.longestSlit).toBe(8);
    a.edges.set(0, { kind: 'join', interval: 2 });
    const b = buildFromDrawing(d, a, { slitMinRun: 1 });
    const gaps = 11;
    const joinCols = new Set<number>();
    for (let k = 0; k < b.join.length; k++) if (b.join[k]) joinCols.add(k % gaps);
    expect([...joinCols]).toEqual([7]);
  });
});

describe('priority 勾 > 戗 > 掼', () => {
  it('outline paints over 戗 teeth, 戗 over 掼 levels', () => {
    const d = createDrawing(8, 1);
    d.cells.set(grid('00001111').cells);
    const a = emptyAssignments();
    a.regions.set(1, { kind: 'guan', colors: [3, 4], stepWidth: 2, from: 'all' });
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'changduan', bandWidth: 4, tooth: 1 }]);
    const b = buildFromDrawing(d, a, { slitMinRun: 1 });
    // row 0: P(0) long tooth (2) into region 1 → 0000 00 then guan levels 3 4 → '00000044'? d=.5,1.5 → level 0 (3), 2.5,3.5 → level 1 (4)
    expect([...b.state.color]).toEqual([0, 0, 0, 0, 0, 0, 4, 4]);
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'changduan', bandWidth: 4, tooth: 1 }, { kind: 'outline', width: 1, color: 5 }]);
    const c = buildFromDrawing(d, a, { slitMinRun: 1 });
    expect(c.techKind.includes(1)).toBe(true);
    expect([...c.state.color].filter((x) => x === 5).length).toBe(1);
  });
});

describe('戗 review fixes: shared runs, edge cases', () => {
  const Ldark0 = (c: number) => (c === 1 ? 90 : 20); // colour 1 is the lightest

  it('U shape: teeth from both ends share a row and never erase it', () => {
    const g = grid('0000000', '0111110', '0111110', '0111110', '0111110');
    const reg = computeRegions(g.cells, 7, 5);
    const out = g.cells.slice();
    const o = applyBoundaryQiang(g.cells, out, reg, 7, 5, Ldark0, 0, { kind: 'qiang', sub: 'changduan', bandWidth: 12, tooth: 3 }, 1);
    // rows 0 and 2: 0s enter from both ends (6 and 3 asked, room 4 → 2 + 2); rows 1 and 3: the 1s
    // would enter one-cell runs of 0 → fallback (4 teeth).
    expect(ascii(out, 7, 5)).toEqual(['0000000', '0111110', '0001000', '0111110', '0001000']);
    expect(o.fallback).toBe(4);
    for (let r = 0; r < 4; r++) expect([...out.subarray(r * 7, r * 7 + 7)].includes(1)).toBe(true);
  });

  it('a thin region between two 戗 boundaries keeps a cell in every row', () => {
    const d = createDrawing(7, 2);
    d.cells.set(grid('0011122', '0011122').cells);
    // palette: 0 and 2 dark, 1 light → both combs point into the 1s
    d.palette = Uint8Array.of(20, 20, 20, 240, 240, 240, 30, 30, 30);
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'mushu', bandWidth: 6, tooth: 3, params: { pitch: 1 } }]);
    a.boundaries.set(1, [{ kind: 'qiang', sub: 'mushu', bandWidth: 6, tooth: 3, params: { pitch: 1 } }]);
    const b = buildFromDrawing(d, a, { slitMinRun: 1 });
    expect(ascii(b.state.color, 7, 2)).toEqual(['0001222', '0001222']);
  });

  it('木梳戗 tooth length is the tooth parameter, not capped by the band', () => {
    const g = grid('0000000000111111111111');
    const reg = computeRegions(g.cells, 22, 1);
    const out = g.cells.slice();
    applyBoundaryQiang(g.cells, out, reg, 22, 1, (c) => (c === 0 ? 20 : 90), 0, { kind: 'qiang', sub: 'mushu', bandWidth: 2, tooth: 8 }, 1);
    expect(ascii(out, 22, 1)).toEqual(['0000000000000000001111']);
  });

  it('a purely horizontal boundary gets no teeth, and says so', () => {
    const d = createDrawing(4, 2);
    d.cells.set(grid('0000', '1111').cells);
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'qiang', sub: 'changduan', bandWidth: 12, tooth: 3 }]);
    const b = buildFromDrawing(d, a, { slitMinRun: 1 });
    expect(b.counts.qiangCells).toBe(0);
    expect(b.counts.qiangNoTeeth).toEqual([0]);
  });

  it('凤尾戗: density 0 draws nothing; with rootRows 1 the direction alternates row by row', () => {
    const wide = grid('0'.repeat(20) + '1'.repeat(20), '0'.repeat(20) + '1'.repeat(20));
    const rw = computeRegions(wide.cells, 40, 2);
    const none = wide.cells.slice();
    applyBoundaryQiang(wide.cells, none, rw, 40, 2, Ldark0, 0, { kind: 'qiang', sub: 'fengwei', bandWidth: 6, tooth: 2, params: { density: 0 } }, 3);
    expect(none).toEqual(wide.cells);
    const out = wide.cells.slice();
    const t = { kind: 'qiang' as const, sub: 'fengwei' as const, bandWidth: 6, tooth: 2, params: { density: 1, rootRows: 1 } };
    applyBoundaryQiang(wide.cells, out, rw, 40, 2, Ldark0, 0, t, 3);
    const { min, max } = qiangLengths(t);
    const row = (r: number) => [...out.subarray(r * 40, r * 40 + 40)];
    // row 0: P (the 0s) into the 1s; row 1: Q (the 1s) into the 0s
    const into1 = row(0).slice(20).filter((c) => c === 0).length;
    const into0 = row(1).slice(0, 20).filter((c) => c === 1).length;
    expect(row(0).slice(0, 20).every((c) => c === 0)).toBe(true);
    expect(row(1).slice(20).every((c) => c === 1)).toBe(true);
    for (const n of [into1, into0]) {
      expect(n).toBeGreaterThanOrEqual(min);
      expect(n).toBeLessThanOrEqual(max);
    }
  });

  it('长短戗 averaged over its 4-row cycle is a mixing ramp across the band', () => {
    const g = grid(...Array(4).fill('0'.repeat(10) + '1'.repeat(10)));
    const reg = computeRegions(g.cells, 20, 4);
    const out = g.cells.slice();
    applyBoundaryQiang(g.cells, out, reg, 20, 4, Ldark0, 0, { kind: 'qiang', sub: 'changduan', bandWidth: 12, tooth: 3 }, 1);
    const shareP = (w: number) => [0, 1, 2, 3].filter((r) => out[r * 20 + w] === 0).length / 4;
    // warps 1–3 | 4–6 | 7–9 ‖ 10–12 | 13–15 | 16+ (edge between 9 and 10)
    expect([3, 5, 8, 11, 14, 17].map(shareP)).toEqual([1, 0.75, 0.5, 0.5, 0.25, 0]);
  });
});
