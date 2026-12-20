import { describe, expect, it } from 'vitest';
import { buildFromDrawing, emptyAssignments } from '../weave/assemble';
import { demoCloud } from '../weave/drawing';
import { packStateTexture } from '../weave/build';
import { buildSchedule, writeStepStates } from '../weave/schedule';
import { cylinderMesh, fitGlbToLoom, parseGlb, proceduralLoom, shuttleMesh, SHUTTLE_SLOT, xf } from './geometry';
import { clothLocal, clothWorld, loomBasis, loomDims, loomLayout, rackSlotX, shedOffset, shuttleRadius, toWorld } from './placement';
import { buildLoomTimeline, fellRows, LOOM_FULL_MAX_SPS, loomFrameAt, PHASE, rackAssignment } from './timeline';
import { composeLoomScene, passY, RACK_MAX } from './scene';

const near = (a: number[], b: number[], e = 1e-6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], -Math.log10(e)));

function demo() {
  const d = demoCloud(60, 40);
  const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 2 });
  const s = b.state;
  const sch = buildSchedule({ warps: s.warps, rows: s.rows, color: d.cells, segments: s.segments });
  return { b, s, sch, tl: buildLoomTimeline(sch, s.segments) };
}

describe('loom placement (Phase 7b)', () => {
  const D = loomDims(240, 150 * 1.61, 1.61);
  it('the basis is orthonormal for any view blend, and the cloth centre stays put', () => {
    for (const m of [0, 0.3, 1]) {
      const { X, Y, Z } = loomBasis(D, m);
      const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      expect(dot(X, Y)).toBeCloseTo(0);
      expect(dot(Y, Z)).toBeCloseTo(0);
      expect(dot(Z, Z)).toBeCloseTo(1);
      near(toWorld(D, m, [0, D.H / 2, 0]), [0, 0, 0]);
    }
  });
  it('off the loom (m = 1) the cloth is the flat off-loom surface', () => {
    near(clothWorld(D, 1, 0, 0), [-120, -D.H / 2, 0]);
    near(clothWorld(D, 1, 240, 150), [120, D.H / 2, 0]);
  });
  it('on the loom the first rows wrap round the cloth beam, joining smoothly', () => {
    const a = clothLocal(D, 0, 0, D.wrapLen), b = clothLocal(D, 0, 0, D.wrapLen - 1e-3);
    expect(Math.hypot(a[1] - b[1], a[2] - b[2])).toBeCloseTo(1e-3, 5); // arc length kept
    expect(clothLocal(D, 0, 0, 0)[2]).toBeLessThan(0); // curls behind the cloth face
  });
  it('the shed is closed at the fell, widest at shedAt, and big enough for the largest shuttle', () => {
    expect(shedOffset(D, 0, 1)).toBe(0);
    expect(shedOffset(D, D.shedAt, 1)).toBeCloseTo(D.shedMax);
    expect(shedOffset(D, D.shedAt * 3, 1)).toBeLessThan(D.shedMax * 0.5);
    const yPass = passY(D, 0) - 1.61;
    expect(shedOffset(D, yPass, 1)).toBeGreaterThan(shuttleRadius(D, 1));
  });
  it('rack hooks span the bar and shuttles never overlap', () => {
    for (const n of [1, 5, 24, RACK_MAX]) {
      const lay = loomLayout(D);
      const xs = Array.from({ length: n }, (_, i) => rackSlotX(D, n, i));
      xs.forEach((x) => expect(Math.abs(x)).toBeLessThanOrEqual(lay.barHalf + 1e-9));
      if (n > 1) expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(2 * shuttleRadius(D, n));
    }
  });
});

describe('shuttle timeline (Phase 7b)', () => {
  it('one pass per segment woven at each step, by its own run', () => {
    const { sch, tl, s } = demo();
    expect(tl.passStart[tl.stepCount]).toBe(sch.groupSegs.length);
    for (let k = 0; k < tl.stepCount; k++)
      for (let i = tl.passStart[k]; i < tl.passStart[k + 1]; i++) {
        const p = tl.passes[i];
        expect(sch.groupSegs[i]).toBe(sch.runs.rowStart[p.row] + s.segments[p.row].findIndex((g) => g.start === p.x0));
        expect(p.x1).toBeGreaterThan(p.x0);
      }
  });
  it('fast playback slides each shuttle end to end; slow playback drops, passes, beats', () => {
    const { tl } = demo();
    const k = 5;
    const fast = loomFrameAt(tl, k + 0.5, LOOM_FULL_MAX_SPS * 10);
    expect(fast.full).toBe(false);
    expect(fast.comb).toBeNull();
    const p = tl.passes[tl.passStart[k]];
    expect(fast.active[0].x).toBeCloseTo((p.x0 + p.x1) / 2);
    const mid = loomFrameAt(tl, k + (PHASE.drop + PHASE.passEnd) / 2, 1);
    expect(mid.full).toBe(true);
    expect(mid.active[0].weftB).toBeCloseTo(p.x1); // out at the far end, the weft laid across
    const beat = loomFrameAt(tl, k + (PHASE.passEnd + PHASE.beatEnd) / 2, 1);
    expect(beat.comb?.press).toBeGreaterThan(0);
    expect(beat.texStep).toBe(k); // not in the cloth until beaten
    expect(loomFrameAt(tl, k + 0.95, 1).texStep).toBe(k + 1);
  });
  it('a finished cloth has no shuttle in the shed', () => {
    const { tl } = demo();
    const f = loomFrameAt(tl, Infinity, 1);
    expect(f.active).toHaveLength(0);
    expect(f.texStep).toBe(tl.stepCount);
  });
  it('rack: every run that is not done keeps a hook when there are enough', () => {
    const { tl } = demo();
    const { slots, shown } = rackAssignment(tl, 0, 1000);
    expect(slots).toBe(tl.runCount);
    expect(new Set(shown).size).toBe(tl.runCount);
  });
  it('rack with fewer hooks than runs: every run weaving has a hook to come from', () => {
    const { tl } = demo();
    const max = 3;
    expect(tl.runCount).toBeGreaterThan(max);
    for (let k = 0; k < tl.stepCount; k++) {
      const { shown } = rackAssignment(tl, k, max);
      for (let i = tl.passStart[k]; i < tl.passStart[k + 1]; i++) {
        const r = tl.passes[i].run;
        // Either it has a hook now, or it shares one whose earlier run is still busy (then it drops from the bar end).
        expect(shown.includes(r) || shown.every((x) => x >= 0)).toBe(true);
      }
    }
  });
  it('fells: the beaten height of each warp', () => {
    const { b, sch, s } = demo();
    const packed = packStateTexture(s);
    writeStepStates(packed, sch, 40, s.cellState);
    const f = fellRows(packed, s.warps, s.rows);
    for (let w = 0; w < s.warps; w++) {
      const r = f[w];
      if (r > 0) expect(packed[((r - 1) * s.warps + w) * 4 + 3]).toBe(2);
      for (let rr = r; rr < s.rows; rr++) expect(packed[(rr * s.warps + w) * 4 + 3]).not.toBe(2);
    }
    expect(b).toBeTruthy();
  });
  it('the scene: hanging shuttles plus the active one, and its weft behind it', () => {
    const { tl, s } = demo();
    const D = loomDims(s.warps, s.rows * s.cellAspect, s.cellAspect);
    const pal = new Float32Array(s.paletteSize * 3).fill(0.5);
    const f = loomFrameAt(tl, 7 + 0.5, 1);
    const sc = composeLoomScene(D, 0, tl, f, pal);
    const shown = Math.min(RACK_MAX, tl.runCount);
    expect(sc.draws.length).toBeGreaterThanOrEqual(2 * shown); // shuttle + pirn each
    expect(sc.wefts.length).toBe(f.active.length);
    expect(sc.focus).not.toBeNull();
  });
});

describe('loom geometry (Phase 7b)', () => {
  it('meshes are well formed', () => {
    for (const m of [cylinderMesh(12), shuttleMesh(), ...proceduralLoom(loomDims(60, 64, 1.61)).parts.map((p) => p.mesh)]) {
      expect(m.pos.length).toBe(m.nrm.length);
      expect(m.idx.length % 3).toBe(0);
      expect(Math.max(...m.idx)).toBeLessThan(m.pos.length / 3);
      expect(m.pos.every(Number.isFinite)).toBe(true);
    }
  });
  it('the shuttle is open on top between the slot ends (to show the pirn)', () => {
    const m = shuttleMesh();
    let topMid = 0;
    for (let f = 0; f < m.idx.length; f += 3) {
      const c = [0, 1, 2].map((k) => (m.pos[m.idx[f] * 3 + k] + m.pos[m.idx[f + 1] * 3 + k] + m.pos[m.idx[f + 2] * 3 + k]) / 3);
      const t = c[0] + 0.5;
      if (t > SHUTTLE_SLOT.t0 + 0.05 && t < SHUTTLE_SLOT.t1 - 0.05 && c[1] > 0.5 && Math.abs(c[2]) < 0.1) topMid++;
    }
    expect(topMid).toBe(0);
  });
  it('parses a GLB and fits it to the loom width', () => {
    // A one-triangle GLB: positions (0,0,0) (2,0,0) (0,1,0), node translated by (5,0,0).
    const pos = new Float32Array([0, 0, 0, 2, 0, 0, 0, 1, 0]);
    const json = {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, translation: [5, 0, 0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ name: 'cord', pbrMetallicRoughness: { baseColorFactor: [0.5, 0.4, 0.1, 1] } }],
      buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    };
    let js = new TextEncoder().encode(JSON.stringify(json));
    const pad = (4 - (js.length % 4)) % 4;
    js = Uint8Array.from([...js, ...Array(pad).fill(0x20)]);
    const total = 12 + 8 + js.length + 8 + 36;
    const buf = new ArrayBuffer(total), dv = new DataView(buf);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true);
    new Uint8Array(buf, 20, js.length).set(js);
    dv.setUint32(20 + js.length, 36, true); dv.setUint32(24 + js.length, 0x004e4942, true);
    new Uint8Array(buf, 28 + js.length, 36).set(new Uint8Array(pos.buffer));
    const a = parseGlb(buf);
    expect(a.parts).toHaveLength(1);
    expect(a.parts[0].material).toBe('rope');
    near(xf(a.parts[0].model, [2, 0, 0]), [7, 0, 0]);
    const D = loomDims(100, 100, 1.61);
    const f = fitGlbToLoom(a, D);
    const x0 = xf(f.parts[0].model, [0, 0, 0])[0], x1 = xf(f.parts[0].model, [2, 0, 0])[0];
    expect(x1 - x0).toBeCloseTo(2 * loomLayout(D).railX);
    expect(() => parseGlb(new ArrayBuffer(16))).toThrow();
  });
});
