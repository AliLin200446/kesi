import { describe, expect, it } from 'vitest';
import { VIDEO_FPS, VIDEO_SECONDS, videoShot } from './video-script';
import { dataCardRows, dataCardTechniques } from './data-card';
import { annotationText } from '../ui/annotation-text';
import { buildFromDrawing, emptyAssignments } from '../weave/assemble';
import { demoCloud } from '../weave/drawing';
import { computeRuns } from '../weave/runs';
import type { WeaveEvent } from '../contracts';

const fit = { yaw: 0, pitch: 0, dist: 500, tx: 0, ty: 0, tz: 0, fov: 0.5 };

describe('video script (C6: orbit → backlight → back)', () => {
  it('is 20–30 s at a fixed rate', () => {
    expect(VIDEO_SECONDS).toBeGreaterThanOrEqual(20);
    expect(VIDEO_SECONDS).toBeLessThanOrEqual(30);
    expect(Number.isInteger(VIDEO_SECONDS * VIDEO_FPS)).toBe(true);
  });
  it('starts on the face, front-lit; backlit in the middle; ends on the back', () => {
    const a = videoShot(0, fit), m = videoShot(12, fit), z = videoShot(VIDEO_SECONDS, fit);
    expect(Math.cos(a.orbit.yaw)).toBeGreaterThan(0.8);
    expect(a.backlight).toBe(0);
    expect(m.backlight).toBe(1);
    expect(Math.cos(m.orbit.yaw)).toBeGreaterThan(0);
    expect(Math.cos(z.orbit.yaw)).toBeLessThan(-0.9);
    expect(z.backlight).toBe(0);
  });
  it('moves smoothly: no jump between frames', () => {
    let prev = videoShot(0, fit);
    for (let f = 1; f <= VIDEO_SECONDS * VIDEO_FPS; f++) {
      const s = videoShot(f / VIDEO_FPS, fit);
      expect(Math.abs(s.orbit.yaw - prev.orbit.yaw)).toBeLessThan(0.05);
      expect(Math.abs(s.orbit.dist - prev.orbit.dist)).toBeLessThan(fit.dist * 0.01);
      expect(Math.abs(s.backlight - prev.backlight)).toBeLessThan(0.05);
      prev = s;
    }
  });
});

describe('data card: counts only', () => {
  const b = buildFromDrawing(demoCloud(96, 60), emptyAssignments(), { slitMinRun: 1 });
  const inp = { build: b, assignments: emptyAssignments(), runs: computeRuns(b.state.segments).count, slitMinRun: 1 };
  it('lists counts as the build gives them, shuttles and colours apart', () => {
    const rows = Object.fromEntries(dataCardRows(inp).map((r) => [r.en, r.value]));
    expect(Object.keys(rows)).toEqual(['Colours', 'Shuttles', 'Slits', 'Thread tails']);
    expect(rows.Shuttles).toBe(String(inp.runs));
    expect(rows.Colours).toBe(String(b.counts.colours));
    expect(rows.Slits).toBe(String(b.counts.slits));
    expect(rows['Thread tails']).toBe(String(inp.runs * 2));
  });
  it('has no time, length or density words', () => {
    const text = JSON.stringify(dataCardRows(inp)) + JSON.stringify(dataCardTechniques(inp));
    expect(text).not.toMatch(/小时|分钟|时长|hour|minute|cm|mm|厘米|毫米|密度|density|≈/i);
  });
  it('plain weave only when nothing else is woven', () => {
    expect(dataCardTechniques(inp)).toEqual({ woven: ['平缂 pingke'], pending: [] });
  });
});

describe('annotation text', () => {
  it('every kind the scheduler emits has 1–3 English words, no numbers; kesi terms in Chinese', () => {
    const kinds: WeaveEvent['kind'][] = ['run-start', 'run-end', 'wait-below', 'join', 'slit-long', 'qiang', 'outline', 'guan-step'];
    for (const kind of kinds) {
      const t = annotationText({ step: 0, row: 0, kind, warp: 0, data: { count: 5 } })!;
      const words = t.en.split(/\s+/).filter((w) => !['the', 'for', 'a'].includes(w.toLowerCase()));
      expect(words.length).toBeGreaterThan(0);
      expect(words.length).toBeLessThanOrEqual(3);
      expect(t.en).not.toMatch(/[0-9\u4e00-\u9fff]/);
      if (t.term) expect(t.term).toMatch(/^[\u4e00-\u9fff]+$/);
    }
    expect(annotationText({ step: 0, row: 0, kind: 'join', warp: 0 })).toEqual({ term: '搭梭', en: 'dasuo' });
  });
});

import { pickAnnotations } from '../ui/annotations';
describe('annotation picking', () => {
  const ev: WeaveEvent[] = [
    { step: 1, row: 0, kind: 'run-start', warp: 0 },
    { step: 2, row: 1, kind: 'wait-below', warp: 5 },
    { step: 2, row: 1, kind: 'run-end', warp: 9 },
    { step: 3, row: 2, kind: 'slit-long', warp: 4 },
    { step: 50, row: 9, kind: 'join', warp: 2 },
  ];
  it('takes the events passed, by priority, at most 2', () => {
    expect(pickAnnotations(ev, 0, 3, 40).map((e) => e.kind)).toEqual(['wait-below', 'slit-long']);
    expect(pickAnnotations(ev, 0, 1, 40).map((e) => e.kind)).toEqual(['run-start']);
    expect(pickAnnotations(ev, 3, 3, 40)).toEqual([]);
  });
  it('a big jump shows only the step landed on; high speed skips run notes', () => {
    expect(pickAnnotations(ev, 0, 50, 40).map((e) => e.kind)).toEqual(['join']);
    expect(pickAnnotations(ev, 0, 1, 500)).toEqual([]);
  });
});

describe('data card techniques (review)', () => {
  it('lists only woven qiang subtypes; pending ones apart', async () => {
    const { computeRegions } = await import('../weave/regions');
    const d = demoCloud(96, 60);
    const reg = computeRegions(d.cells, d.warps, d.rows);
    const ids = reg.boundaries.map((_, i) => i).filter((i) => reg.boundaries[i]);
    const a = emptyAssignments();
    a.boundaries.set(ids[0], [{ kind: 'qiang', sub: 'changduan', bandWidth: 12, tooth: 3 } as never]);
    a.boundaries.set(ids[1], [{ kind: 'qiang', sub: 'xushi', bandWidth: 12, tooth: 3 } as never]);
    a.boundaries.set(999999, [{ kind: 'qiang', sub: 'mushu', bandWidth: 12, tooth: 3 } as never]);
    const b = buildFromDrawing(d, a, { slitMinRun: 1 }, reg);
    const t = dataCardTechniques({ build: b, assignments: a, runs: 1, slitMinRun: 1 });
    const q = t.woven.filter((x) => x.includes('戗')).join(' ');
    expect(b.counts.qiangCells).toBeGreaterThan(0);
    expect(q).toContain('长短戗');
    expect(q).not.toContain('虚实戗');
    expect(q).not.toContain('木梳戗');
    expect(t.pending.join()).toContain('boundary');
  });
});

import { scrollLayout } from './mount';
describe('hanging-scroll mount layout', () => {
  for (const [iw, ih] of [[1600, 1600], [2400, 1200], [900, 2400]]) {
    it(`keeps the cloth at its own size, inside the mount (${iw}×${ih})`, () => {
      const L = scrollLayout(iw, ih);
      expect(L.cloth.w).toBe(iw);
      expect(L.cloth.h).toBe(ih);
      expect(L.cloth.x).toBeGreaterThan(0);
      expect(L.cloth.x + L.cloth.w).toBeLessThan(L.width);
      // 引首 above the cloth, 天头 above it, 地杆 below everything.
      expect(L.title.y + L.title.h).toBeLessThanOrEqual(L.cloth.y);
      expect(L.top.y + L.top.h).toBeLessThanOrEqual(L.title.y);
      expect(L.roller.y).toBeGreaterThan(L.cloth.y + L.cloth.h);
      expect(L.roller.y + L.roller.h).toBeLessThanOrEqual(L.height);
      // The 天头 is taller than the 地头.
      expect(L.top.h).toBeGreaterThan(L.roller.y - (L.cloth.y + L.cloth.h));
      // The border frames both.
      expect(L.border.x).toBeLessThan(L.cloth.x);
      expect(L.border.y + L.border.h).toBeGreaterThan(L.cloth.y + L.cloth.h);
    });
  }
});
