import { describe, expect, it } from 'vitest';
import type { WeaveEvent } from '../contracts';
import { buildFromDrawing, emptyAssignments } from '../weave/assemble';
import { demoCloud } from '../weave/drawing';
import { buildSchedule } from '../weave/schedule';
import { buildPacing, keyMoments, PACING, rateAt, secondsLeft } from './pacing';
import { LOOM_FULL_MAX_SPS } from './timeline';

function demoSchedule(w = 240, h = 150) {
  const d = demoCloud(w, h);
  const b = buildFromDrawing(d, emptyAssignments(), { slitMinRun: 2 });
  const s = b.state;
  return buildSchedule({ warps: s.warps, rows: s.rows, color: s.color, segments: s.segments, join: b.join, techKind: b.techKind, slit: b.slit, regionId: b.regions.regionId });
}

describe('pacing (③ weaves itself)', () => {
  const sch = demoSchedule();
  const p = buildPacing(sch.stepCount, sch.events);

  it('the demo lasts 30–40 s', () => {
    expect(p.total).toBeGreaterThan(30);
    expect(p.total).toBeLessThan(40);
    expect(Math.abs(p.total - PACING.target)).toBeLessThan(0.5);
  });

  it('the first passes are slow enough to show in full', () => {
    for (let k = 0; k < PACING.intro; k++) expect(rateAt(p, k + 0.5)).toBeLessThanOrEqual(LOOM_FULL_MAX_SPS);
    expect(rateAt(p, sch.stepCount - 1)).toBeGreaterThan(rateAt(p, PACING.intro));
  });

  it('slows at each key moment (about a second around it)', () => {
    expect(p.keys.length).toBeGreaterThan(0);
    for (const m of p.keys) {
      if (m.step < PACING.intro + PACING.ramp) continue;
      expect(p.tau[m.step]).toBeGreaterThanOrEqual(PACING.keyTau * 0.99);
      expect(p.tau[m.step]).toBeGreaterThan(p.tau[Math.min(sch.stepCount - 1, m.step + 8)] * 2);
      let around = 0;
      for (let k = m.step - 4; k <= m.step + 4; k++) if (k >= 0 && k < sch.stepCount) around += p.tau[k];
      expect(around).toBeGreaterThan(0.8);
      expect(around).toBeLessThan(2.2);
    }
  });

  it('key moments: the first of each kind; a change of shuttle is not the first shuttle', () => {
    const ev: WeaveEvent[] = [
      { step: 0, row: 0, kind: 'run-start', warp: 0 },
      { step: 3, row: 1, kind: 'slit-long', warp: 5 },
      { step: 5, row: 2, kind: 'run-start', warp: 9 },
      { step: 7, row: 3, kind: 'slit-long', warp: 6 },
      { step: 9, row: 4, kind: 'wait-below', warp: 2 },
    ];
    expect(keyMoments(ev).map((m) => [m.step, m.event.kind])).toEqual([[3, 'slit-long'], [5, 'run-start'], [9, 'wait-below']]);
  });

  it('a tiny design is never stretched past the intro pace; a huge one still fits', () => {
    const tiny = buildPacing(6, []);
    for (const t of tiny.tau) expect(t).toBeLessThanOrEqual(PACING.introTau + 1e-6);
    const big = buildPacing(20000, []);
    expect(Math.abs(big.total - PACING.target)).toBeLessThan(0.5);
    expect(buildPacing(0, []).total).toBe(0);
  });

  it('seconds left falls to zero at the end', () => {
    expect(secondsLeft(p, 0)).toBeCloseTo(p.total, 3);
    expect(secondsLeft(p, sch.stepCount)).toBe(0);
  });
});

describe('pacing edge cases', () => {
  const ev = (step: number, kind: WeaveEvent['kind']): WeaveEvent => ({ step, row: step, kind, warp: 0 });
  it('one step: one intro step, no failure', () => {
    const p = buildPacing(1, []);
    expect(p.tau.length).toBe(1);
    expect(p.total).toBeCloseTo(PACING.introTau, 5);
    expect(rateAt(p, 0.5)).toBeCloseTo(1 / PACING.introTau, 5);
  });
  it('a key moment inside the intro is named but adds no extra slow-down', () => {
    const p = buildPacing(400, [ev(2, 'slit-long')]);
    expect(p.keys.map((k) => k.step)).toEqual([2]);
    expect(p.tau[2]).toBeCloseTo(PACING.introTau, 5);
  });
  it('two key moments on one step slow down once', () => {
    const one = buildPacing(400, [ev(100, 'wait-below')]);
    const two = buildPacing(400, [ev(100, 'wait-below'), ev(100, 'run-start')]);
    expect(two.keys.length).toBe(2);
    expect(two.tau[100]).toBeCloseTo(one.tau[100], 5);
  });
});
