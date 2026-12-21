import { describe, expect, it } from 'vitest';
import { emptyAssignments } from './assemble';
import { demoCloud } from './drawing';
import { FLAG_SLIT_LEFT, FLAG_SLIT_RIGHT } from './state';
import { computeRegions } from './regions';
import {
  applyChoice, BOUNDARY_CHOICES, choicePreview, currentChoice, guanApplies, guideTargets, REGION_CHOICES, sampleSwatch, SWATCH, targetAnchor, type ChoiceKey,
} from './guide';

import { JOIN_INTERVAL_DEFAULT } from './craft-constants';
import { FLAG_JOIN_RIGHT } from './state';

const P = { guanStep: 2, outlineWidth: 1 as const, join: { kind: 'join' as const, interval: JOIN_INTERVAL_DEFAULT } };

function inCrop(p: ReturnType<typeof choicePreview>, f: (i: number) => boolean): number {
  const [w0, r0, w1, r1] = p.crop;
  let n = 0;
  for (let r = r0; r < r1; r++) for (let w = w0; w < w1; w++) if (f(r * p.warps + w)) n++;
  return n;
}
const slits = (p: ReturnType<typeof choicePreview>) => inCrop(p, (i) => (p.flags[i] & (FLAG_SLIT_LEFT | FLAG_SLIT_RIGHT)) !== 0);
const colourDiff = (a: ReturnType<typeof choicePreview>, b: ReturnType<typeof choicePreview>) => inCrop(a, (i) => a.color[i] !== b.color[i]);

describe('② guide: only woven techniques', () => {
  it('offers 2 region and 6 boundary choices, none of the unwoven ones', () => {
    expect(REGION_CHOICES.map((c) => c.key)).toEqual(['plain', 'guan']);
    expect(BOUNDARY_CHOICES.map((c) => c.key)).toEqual(['slit', 'join', 'outline', 'changduan', 'mushu', 'fengwei']);
    const all = [...REGION_CHOICES, ...BOUNDARY_CHOICES].map((c) => c.key as string);
    for (const no of ['jie', 'baoxin', 'xushi', 'hehua']) expect(all).not.toContain(no);
  });
});

describe('② guide: large previews come from the real build', () => {
  const pv = Object.fromEntries([...REGION_CHOICES, ...BOUNDARY_CHOICES].map((c) => [c.key, choicePreview(c.key, P)])) as Record<ChoiceKey, ReturnType<typeof choicePreview>>;

  it('boundary choices are woven on the sample swatch, region choices on the sample cloud', () => {
    for (const c of BOUNDARY_CHOICES) expect(pv[c.key].swatch, c.key).toBe(true);
    for (const c of REGION_CHOICES) expect(pv[c.key].swatch, c.key).toBe(false);
    expect(pv.slit.warps).toBe(SWATCH.warps);
  });
  it('on the swatch, 留缝 is one open slit the full height; 搭梭 closes it at the default interval', () => {
    // The straight boundary: one open slit on every row.
    expect(slits(pv.slit)).toBe(2 * SWATCH.rows);
    const joins = inCrop(pv.join, (i) => (pv.join.flags[i] & FLAG_JOIN_RIGHT) !== 0);
    // Joins at rows k·interval (the first row stays open): the real rule, not a picture.
    expect(joins).toBe(Math.ceil(SWATCH.rows / JOIN_INTERVAL_DEFAULT) - 1);
    expect(joins).toBeGreaterThanOrEqual(3);
    expect(slits(pv.join)).toBe(2 * (SWATCH.rows - joins));
  });
  it('a shorter join interval closes more of the same edge (the rule, not a picture)', () => {
    const j2 = choicePreview('join', { ...P, join: { kind: 'join', interval: 3 } });
    const count = (p: typeof j2) => inCrop(p, (i) => (p.flags[i] & FLAG_JOIN_RIGHT) !== 0);
    expect(count(j2)).toBeGreaterThan(count(pv.join));
    expect(slits(j2)).toBeLessThan(slits(pv.join));
  });
  it('勾 and each 戗 change the colours at the boundary; 掼 changes the cloud', () => {
    for (const k of ['outline', 'changduan', 'mushu', 'fengwei'] as const) expect(colourDiff(pv[k], pv.slit), k).toBeGreaterThan(5);
    expect(colourDiff(pv.guan, pv.plain)).toBeGreaterThan(50);
    // The three 戗 differ from each other.
    expect(colourDiff(pv.changduan, pv.mushu)).toBeGreaterThan(0);
    expect(colourDiff(pv.mushu, pv.fengwei)).toBeGreaterThan(0);
  });
  it('crops stay inside the cloth', () => {
    for (const p of Object.values(pv)) {
      const [w0, r0, w1, r1] = p.crop;
      expect(w0).toBeGreaterThanOrEqual(0);
      expect(r0).toBeGreaterThanOrEqual(0);
      expect(w1).toBeLessThanOrEqual(p.warps);
      expect(r1).toBeLessThanOrEqual(p.rows);
      expect(w1 - w0).toBeGreaterThan(20);
      expect(r1 - r0).toBeGreaterThanOrEqual(SWATCH.rows);
    }
  });
});

describe('② guide: choices and targets', () => {
  const d = demoCloud(120, 75);
  const reg = computeRegions(d.cells, d.warps, d.rows);
  it('every choice reads back as itself', () => {
    const a = emptyAssignments();
    const tr = guideTargets(reg).find((t) => t.kind === 'region')!;
    const tb = guideTargets(reg).find((t) => t.kind === 'boundary')!;
    for (const c of REGION_CHOICES) {
      applyChoice(a, reg, d.palette, tr, c.key, P);
      expect(currentChoice(a, tr)).toBe(c.key);
    }
    for (const c of BOUNDARY_CHOICES) {
      applyChoice(a, reg, d.palette, tb, c.key, P);
      expect(currentChoice(a, tb)).toBe(c.key);
    }
    // Back to slit: no technique left behind; the choice is stored, so a new
    // default for the other boundaries does not flip it.
    applyChoice(a, reg, d.palette, tb, 'slit', P);
    expect(a.boundaries.has(tb.id)).toBe(false);
    a.defaultEdge = P.join;
    expect(currentChoice(a, tb)).toBe('slit');
    // 勾 / 戗 keep the boundary's own slit / join handling.
    applyChoice(a, reg, d.palette, tb, 'join', P);
    applyChoice(a, reg, d.palette, tb, 'changduan', P);
    expect(a.edges.get(tb.id)?.kind).toBe('join');
  });
  it('掼 only applies to a region with a boundary', () => {
    const one = computeRegions(new Uint8Array(20 * 10), 20, 10);
    expect(guanApplies(one, 0)).toBe(false);
    expect(guanApplies(reg, guideTargets(reg)[0].id)).toBe(true);
  });
  it('asks about a region first, then a boundary; the ground is left alone', () => {
    const t = guideTargets(reg);
    expect(t[0].kind).toBe('region');
    expect(t[1].kind).toBe('boundary');
    const ground = reg.regions.slice().sort((x, y) => y.cellCount - x.cellCount)[0].id;
    expect(t.some((x) => x.kind === 'region' && x.id === ground)).toBe(false);
  });
  it('a one-colour drawing has nothing to ask', () => {
    const one = computeRegions(new Uint8Array(20 * 10), 20, 10);
    expect(guideTargets(one)).toEqual([]);
  });
});

describe('② guide: where the leader line starts', () => {
  it('a boundary anchors on its straight vertical run, a region inside itself', () => {
    const d = sampleSwatch();
    const r = computeRegions(d.cells, d.warps, d.rows);
    const b = targetAnchor(r, d.warps, d.rows, { kind: 'boundary', id: 0 })!;
    expect(b[0]).toBe(SWATCH.warps / 2); // the gap between the two halves
    expect(b[1]).toBe(SWATCH.rows / 2); // halfway up the run
    const cloud = demoCloud(240, 150);
    const cr = computeRegions(cloud.cells, cloud.warps, cloud.rows);
    for (const t of guideTargets(cr)) {
      const a = targetAnchor(cr, cloud.warps, cloud.rows, t, cloud.cellAspect)!;
      expect(a).not.toBeNull();
      if (t.kind === 'region') expect(cr.regionId[Math.floor(a[1]) * cloud.warps + Math.floor(a[0])]).toBe(t.id); // a ring anchors on itself, not its hole
    }
  });
  it('a region with a hole anchors well inside itself, not on the rim', () => {
    // A 30×30 block of colour 1 with a 10×10 hole of colour 2 in its middle, on ground 0.
    const W = 40, H = 40, cells = new Uint8Array(W * H);
    for (let r = 5; r < 35; r++) for (let w = 5; w < 35; w++) cells[r * W + w] = r >= 15 && r < 25 && w >= 15 && w < 25 ? 2 : 1;
    const rg = computeRegions(cells, W, H);
    const id = rg.regionId[6 * W + 6];
    const [x, y] = targetAnchor(rg, W, H, { kind: 'region', id })!;
    expect(rg.regionId[Math.floor(y) * W + Math.floor(x)]).toBe(id);
    // At least 3 cells from the hole and from the outer edge (the band is 10 wide).
    const toHole = Math.hypot(Math.max(15 - x, 0, x - 25), Math.max(15 - y, 0, y - 25));
    const toOuter = Math.min(x - 5, 35 - x, y - 5, 35 - y);
    expect(Math.min(toHole, toOuter)).toBeGreaterThanOrEqual(3);
  });
  it('a large block anchors ANCHOR_DEPTH in from its edge; a thin strip on its middle', () => {
    // 40×40 block of colour 1 at [10, 50) on a 60×60 ground.
    const W = 60, H = 60, cells = new Uint8Array(W * H);
    for (let r = 10; r < 50; r++) for (let w = 10; w < 50; w++) cells[r * W + w] = 1;
    let rg = computeRegions(cells, W, H);
    const [x, y] = targetAnchor(rg, W, H, { kind: 'region', id: rg.regionId[20 * W + 20] })!;
    const edge = Math.min(x - 10, 50 - x, y - 10, 50 - y);
    expect(edge).toBeGreaterThanOrEqual(4);
    expect(edge).toBeLessThanOrEqual(6);
    // A 4-wide strip, thinner than 2 × ANCHOR_DEPTH: its most interior column.
    cells.fill(0);
    for (let r = 10; r < 50; r++) for (let w = 20; w < 24; w++) cells[r * W + w] = 1;
    rg = computeRegions(cells, W, H);
    const [sx] = targetAnchor(rg, W, H, { kind: 'region', id: rg.regionId[20 * W + 21] })!;
    expect(Math.min(sx - 20, 24 - sx)).toBeCloseTo(1.5, 5);
  });
});
