import { describe, expect, it } from 'vitest';
import { buildFromDrawing, emptyAssignments } from './assemble';
import { createDrawing, defaultPalette, demoCloud, floodFill, paintDisc, threadRack } from './drawing';
import { applyBoundaryOutlines } from './outline-boundary';
import { previewTechnique } from './preview';
import { computeRegions } from './regions';
import { FLAG_JOIN_LEFT, FLAG_SLIT_LEFT, FLAG_TECHNIQUE_MASK, Technique } from './state';

/** Grid from ASCII rows, TOP row first (row 0 = bottom). Digits = palette index. */
function grid(...top: string[]) {
  const rows = top.length;
  const warps = top[0].length;
  const cells = new Uint8Array(warps * rows);
  top.forEach((s, k) => [...s].forEach((ch, w) => (cells[(rows - 1 - k) * warps + w] = +ch)));
  return { warps, rows, cells };
}
const ascii = (cells: Uint8Array, warps: number, rows: number) =>
  Array.from({ length: rows }, (_, k) => [...cells.subarray((rows - 1 - k) * warps, (rows - k) * warps)].join(''));

describe('computeRegions', () => {
  it('numbers 4-connected regions in scan order and collects one boundary per pair', () => {
    const g = grid('0011', '0211', '0011'); // the 2 touches 0 (left, top, bottom) and 1 (right)
    const reg = computeRegions(g.cells, g.warps, g.rows);
    expect(reg.regions.map((r) => r.color)).toEqual([0, 1, 2]);
    expect(reg.regions[2]).toMatchObject({ cellCount: 1, bbox: [1, 1, 2, 2] });
    // boundaries sorted by (a,b): 0|1 , 0|2 , 1|2
    expect(reg.boundaries.map((b) => [b.a, b.b])).toEqual([[0, 1], [0, 2], [1, 2]]);
    const b02 = reg.boundaries[1];
    expect([...b02.vEdges]).toEqual([1 * 3 + 0]); // row 1, gap 0
    expect([...b02.hEdges].sort()).toEqual([1, 4 + 1]); // below (0,1)|(1,1) and above (1,1)|(2,1)
  });

  it('diagonal contact is not adjacency; one colour in two places is two regions', () => {
    const g = grid('10', '01');
    const reg = computeRegions(g.cells, 2, 2);
    expect(reg.regions.length).toBe(4);
  });

  it('handles one row, one column and a single cell', () => {
    expect(computeRegions(Uint8Array.of(0, 0, 1), 3, 1).boundaries.length).toBe(1);
    expect(computeRegions(Uint8Array.of(0, 1, 1), 1, 3).boundaries[0].hEdges.length).toBe(1);
    expect(computeRegions(Uint8Array.of(5), 1, 1)).toMatchObject({ regions: [{ color: 5, cellCount: 1 }], boundaries: [] });
  });
});

describe('paint and fill', () => {
  it('flood fill stays inside the 4-connected region', () => {
    const d = createDrawing(4, 3);
    d.cells.set(grid('0100', '0100', '0111').cells);
    expect(floodFill(d, 0, 0, 2)).toBe(3); // the 0s left of the wall
    expect(ascii(d.cells, 4, 3)).toEqual(['2100', '2100', '2111']);
    expect(floodFill(d, 0, 0, 2)).toBe(0); // same colour: no-op
  });

  it('a radius-0 brush paints one cell; the brush is clipped at the edges', () => {
    const d = createDrawing(3, 3);
    expect(paintDisc(d, 1, 1, 0, 4)).toBe(1);
    expect(paintDisc(d, 0, 0, 1, 4)).toBeGreaterThan(1);
    expect(d.cells.every((c) => c === 0 || c === 4)).toBe(true);
  });
});

describe('palettes and demo', () => {
  it('12 default threads, 96 rack threads', () => {
    expect(defaultPalette().length).toBe(36);
    expect(threadRack().length).toBe(96);
  });
  it('the demo cloud uses ground, white, red, blue', () => {
    const d = demoCloud();
    const used = new Set(d.cells);
    for (const c of [0, 1, 3, 7]) expect(used.has(c)).toBe(true);
  });
});

describe('applyBoundaryOutlines', () => {
  it('outlines inside the darker region: width 2 on vertical edges, 1 row on horizontal edges', () => {
    // palette: 0 white, 1 black-ish red, 2 ink
    const pal = Uint8Array.of(240, 240, 240, 120, 20, 30, 10, 10, 10);
    const g = grid('0000', '0111', '0111');
    const reg = computeRegions(g.cells, 4, 3);
    const out = applyBoundaryOutlines(g.cells, 4, 3, pal, reg, new Map([[0, { kind: 'outline', width: 2 }]]));
    // region 1 (colour 1) is darker than 0, so the stroke is inside it, in ink (2, lowest L)
    expect(ascii(out.cells, 4, 3)).toEqual(['0000', '0222', '0221']);
    expect(ascii(out.outline, 4, 3)).toEqual(['0000', '0111', '0110']);
  });
});

describe('buildFromDrawing', () => {
  const d = createDrawing(6, 6);
  d.cells.set(grid('000111', '000111', '000111', '000111', '000111', '000111').cells);

  it('default slit: one full-height slit, no joins', () => {
    const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 3 });
    expect(b.stats.slitLengths).toEqual([6]);
    expect(b.joinCount).toBe(0);
    expect(b.state.flags[3] & FLAG_SLIT_LEFT).toBeTruthy();
  });

  it('global join switch, then a per-boundary override back to slit', () => {
    const a = emptyAssignments({ kind: 'join', interval: 2 });
    const j = buildFromDrawing(d, a, { slitMinRun: 3 });
    expect(j.joinCount).toBeGreaterThan(0);
    expect(Math.max(...j.stats.slitLengths)).toBeLessThan(6);
    expect([...j.state.flags].some((f) => f & FLAG_JOIN_LEFT)).toBe(true);
    a.edges.set(0, { kind: 'slit' });
    expect(buildFromDrawing(d, a, { slitMinRun: 3 }).joinCount).toBe(0);
  });

  it('outline is woven and tagged; unimplemented techniques are reported as pending', () => {
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'outline', width: 1 }, { kind: 'qiang', sub: 'fengwei', bandWidth: 8, tooth: 3 }]);
    a.regions.set(1, { kind: 'guan', colors: [3, 2], stepWidth: 2, from: 'all' });
    const b = buildFromDrawing(d, a, { slitMinRun: 3 });
    expect(b.outlineCells).toBe(6);
    expect([...b.state.flags].filter((f) => (f & FLAG_TECHNIQUE_MASK) === Technique.Outline).length).toBe(6);
    expect(b.pending).toEqual({ regions: [1], boundaries: [0] });
  });
});

describe('previewTechnique', () => {
  const pal = defaultPalette();
  it('outline and 长短戗 run real rules; the rest are placeholders', () => {
    const o = previewTechnique({ kind: 'outline' }, [1, 3], pal);
    expect(o.placeholder).toBe(false);
    expect(o.cells.includes(5)).toBe(true); // ink is the darkest default thread
    const q = previewTechnique({ kind: 'qiang', sub: 'changduan' }, [1, 3], pal);
    expect(q.placeholder).toBe(false);
    const flat = previewTechnique({ kind: 'jie' }, [1, 3], pal);
    // teeth: some row has more than one A|B change
    const changes = (c: Uint8Array) => {
      let m = 0;
      for (let r = 0; r < q.rows; r++) {
        let k = 0;
        for (let w = 1; w < q.warps; w++) if (c[r * q.warps + w] !== c[r * q.warps + w - 1]) k++;
        m = Math.max(m, k);
      }
      return m;
    };
    expect(changes(q.cells)).toBeGreaterThan(1);
    expect(changes(flat.cells)).toBe(1);
    expect(flat.placeholder).toBe(true);
  });
});

describe('remapAssignments', () => {
  it('follows regions whose ids shift after an edit and drops vanished ones', async () => {
    const { remapAssignments } = await import('./assemble');
    const before = computeRegions(grid('0011', '0011').cells, 4, 2);
    const a = emptyAssignments();
    a.regions.set(1, { kind: 'jie', color: 5, bandWidth: 2 });
    a.boundaries.set(0, [{ kind: 'outline', width: 1 }]);
    a.edges.set(0, { kind: 'join', interval: 2 });
    // A colour-2 cell appears bottom-left: scan order renumbers every region.
    const after = computeRegions(grid('0011', '2011').cells, 4, 2);
    const m = remapAssignments(a, before, after);
    const ones = after.regions.find((r) => r.color === 1)!.id;
    expect([...m.assignments.regions.keys()]).toEqual([ones]);
    const zeros = after.regions.find((r) => r.color === 0)!.id;
    const b01 = after.boundaries.find((b) => b.a === Math.min(zeros, ones) && b.b === Math.max(zeros, ones))!.id;
    expect(ones).not.toBe(1);
    expect([...m.assignments.boundaries.keys()]).toEqual([b01]);
    expect([...m.assignments.edges.keys()]).toEqual([b01]);
    expect(m.dropped).toBe(0);
    // Painting over all the 1s removes region 1 and the boundary.
    const gone = computeRegions(grid('0000', '0000').cells, 4, 2);
    expect(remapAssignments(a, before, gone).dropped).toBe(3);
  });
});
