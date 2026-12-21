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
  it('the demo cloud uses ground, white, madder, ochre and umber', () => {
    const d = demoCloud();
    const used = new Set(d.cells);
    for (const c of [0, 1, 3, 10, 11]) expect(used.has(c)).toBe(true);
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

  it('outline is woven and tagged; techniques after the MVP are reported as pending', () => {
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'outline', width: 1 }, { kind: 'qiang', sub: 'hehua', bandWidth: 8, tooth: 3 }]);
    a.regions.set(1, { kind: 'jie', color: 3, bandWidth: 2 });
    const b = buildFromDrawing(d, a, { slitMinRun: 3 });
    expect(b.outlineCells).toBe(6);
    expect([...b.state.flags].filter((f) => (f & FLAG_TECHNIQUE_MASK) === Technique.Outline).length).toBe(6);
    expect(b.pending).toEqual({ regions: [1], boundaries: [0] });
  });
});

describe('previewTechnique', () => {
  const pal = defaultPalette();
  it('outline, 掼 and 长短 / 木梳 / 凤尾戗 run real rules; 结 and the P1 戗 are placeholders', () => {
    for (const t of [{ kind: 'guan' }, { kind: 'qiang', sub: 'mushu' }, { kind: 'qiang', sub: 'fengwei' }] as const)
      expect(previewTechnique(t, [1, 3], pal).placeholder).toBe(false);
    for (const sub of ['baoxin', 'xushi', 'hehua'] as const)
      expect(previewTechnique({ kind: 'qiang', sub }, [1, 3], pal).placeholder).toBe(true);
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
    // Teeth move the colour change along each row; rows still change colour once.
    expect(q.cells).not.toEqual(flat.cells);
    expect(changes(q.cells)).toBe(1);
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

describe('review fixes (phase 2)', () => {
  const two = () => {
    const d = createDrawing(6, 6);
    d.cells.set(grid('000111', '000111', '000111', '000111', '000111', '000111').cells);
    return d;
  };

  it('a join override also covers the slit an outline creates inside the region', () => {
    const d = two();
    const a = emptyAssignments();
    a.boundaries.set(0, [{ kind: 'outline', width: 1 }]);
    a.edges.set(0, { kind: 'join', interval: 2 });
    const b = buildFromDrawing(d, a, { slitMinRun: 3 });
    const gaps = 5;
    // Two slit columns now: the original edge and the one beside the outline. Both get joins.
    const cols = new Set<number>();
    for (let k = 0; k < b.join.length; k++) if (b.join[k]) cols.add(k % gaps);
    expect(cols.size).toBe(2);
  });

  it('an outline never lands ink on ink: on the darkest region it goes to the other side', () => {
    const pal = Uint8Array.of(240, 240, 240, 10, 10, 10); // 0 white, 1 ink (darkest)
    const g = grid('0011', '0011');
    const reg = computeRegions(g.cells, 4, 2);
    const out = applyBoundaryOutlines(g.cells, 4, 2, pal, reg, new Map([[0, { kind: 'outline', width: 1 }]]));
    expect(ascii(out.cells, 4, 2)).toEqual(['0111', '0111']);
    expect([...out.owner].filter((o) => o === 0).length).toBe(2);
  });

  it('remap counts a technique lost when two regions merge', async () => {
    const { remapAssignments } = await import('./assemble');
    const before = computeRegions(grid('010', '010').cells, 3, 2); // regions: 0 (left), 1 (the 1s), 2 (right)
    const a = emptyAssignments();
    a.regions.set(0, { kind: 'jie', color: 1, bandWidth: 2 });
    a.regions.set(2, { kind: 'guan', colors: [1, 0], stepWidth: 2, from: 'all' });
    const after = computeRegions(grid('000', '000').cells, 3, 2);
    const m = remapAssignments(a, before, after);
    expect(m.assignments.regions.size).toBe(1);
    expect(m.assignments.regions.get(0)?.kind).toBe('jie'); // the lower old id wins
    expect(m.dropped).toBe(1);
  });

  it('join minLength is inclusive (CONTRACT §3.3: length >= minLength)', () => {
    const d = createDrawing(2, 3);
    d.cells.set(grid('01', '01', '01').cells); // one slit, 3 rows
    const join = (minLength: number) =>
      buildFromDrawing(d, emptyAssignments({ kind: 'join', interval: 2, minLength }), { slitMinRun: 1 }).joinCount;
    expect(join(3)).toBe(1);
    expect(join(4)).toBe(0);
  });

  it('image drafts put the most used thread in slot 0 (the ground)', async () => {
    const { drawingFromImage } = await import('./drawing');
    const W = 40, H = 30, data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const dark = i % W < 6; // a thin black stripe on a light ground
      data.set(dark ? [0, 0, 0, 255] : [230, 200, 160, 255], i * 4);
    }
    const d = drawingFromImage({ width: W, height: H, data }, 40, 18, 2);
    expect(d.palette[0]).toBeGreaterThan(150); // ground is the light colour
    const zeros = d.cells.filter((c) => c === 0).length;
    expect(zeros).toBeGreaterThan(d.cells.length / 2);
  });

  it('stroke cells are 4-connected', async () => {
    const { strokeCells } = await import('./drawing');
    const cells = [[0, 0], ...strokeCells(0, 0, 4, 3)];
    for (let k = 1; k < cells.length; k++) {
      const [w0, r0] = cells[k - 1], [w1, r1] = cells[k];
      expect(Math.abs(w1 - w0) + Math.abs(r1 - r0)).toBe(1);
    }
    expect(cells.at(-1)).toEqual([4, 3]);
    expect(strokeCells(2, 2, 2, 2)).toEqual([]);
  });
});

describe('brush, stroke and fill preview (Phase 7a)', () => {
  it('paintBrush: size 1 paints exactly the cell under the point; size grows the disc', async () => {
    const { paintBrush } = await import('./drawing');
    const d = createDrawing(40, 40);
    expect(paintBrush(d, 10.3, 10.7, 1, 2)).toBe(1);
    expect(d.cells[10 * 40 + 10]).toBe(2);
    const e = createDrawing(60, 60);
    const n6 = paintBrush(e, 30, 30, 6, 3);
    const f = createDrawing(60, 60);
    const n12 = paintBrush(f, 30, 30, 12, 3);
    expect(n12).toBeGreaterThan(3 * n6);
    // Round in physical units: about as many warps across as rows × cellAspect up.
    let wMin = 99, wMax = -1, rMin = 99, rMax = -1;
    f.cells.forEach((v, i) => {
      if (v !== 3) return;
      const w = i % 60, r = Math.floor(i / 60);
      wMin = Math.min(wMin, w); wMax = Math.max(wMax, w); rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
    });
    expect(wMax - wMin + 1).toBe(12);
    expect(Math.abs((rMax - rMin + 1) * f.cellAspect - 12)).toBeLessThan(2);
  });
  it('strokeStamps: a fast diagonal leaves no gap, even with a 1-cell brush', async () => {
    const { paintBrush, paintStroke, strokeStamps } = await import('./drawing');
    const d = createDrawing(100, 60);
    paintBrush(d, 2.5, 2.5, 1, 1);
    paintStroke(d, 2.5, 2.5, 90.2, 47.9, 1, 1);
    // 4-connected path from start to end through painted cells.
    const seen = new Uint8Array(d.cells.length), q = [2 * 100 + 2];
    seen[q[0]] = 1;
    while (q.length) {
      const i = q.pop()!, w = i % 100;
      for (const j of [w > 0 ? i - 1 : -1, w < 99 ? i + 1 : -1, i - 100, i + 100])
        if (j >= 0 && j < d.cells.length && !seen[j] && d.cells[j] === 1) { seen[j] = 1; q.push(j); }
    }
    expect(seen[47 * 100 + 90]).toBe(1);
    expect(strokeStamps(3, 3, 3, 3, 6, d.cellAspect)).toEqual([]);
  });
  it('floodMask marks exactly what floodFill changes, without changing anything', async () => {
    const { floodMask } = await import('./drawing');
    const d = demoCloud(60, 40);
    const before = d.cells.slice();
    const { mask, count } = floodMask(d, 1, 1, 3);
    expect(d.cells).toEqual(before);
    const e = { ...d, cells: d.cells.slice() };
    expect(floodFill(e, 1, 1, 3)).toBe(count);
    e.cells.forEach((v, i) => expect(v !== before[i]).toBe(mask[i] === 1));
  });
});
