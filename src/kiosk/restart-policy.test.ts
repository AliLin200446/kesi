import { describe, expect, it } from 'vitest';
import shell from '../../kiosk/KESI.html?raw';
import { nextRestart, RESTARTS, STALL, stalled } from './restart-policy';

describe('restart policy', () => {
  it('allows a few restarts in a row, then stops', () => {
    let t: number[] | null = [];
    for (let i = 0; i < RESTARTS.max; i++) t = nextRestart(t!, 1000 + i);
    expect(t).toHaveLength(RESTARTS.max);
    expect(nextRestart(t!, 2000)).toBeNull();
  });
  it('forgets old restarts, and times from a clock set back', () => {
    const old = Array.from({ length: RESTARTS.max }, (_, i) => i);
    expect(nextRestart(old, RESTARTS.windowMs + 100)).toEqual([RESTARTS.windowMs + 100]);
    expect(nextRestart([9e12, 9e12, 9e12], 5)).toEqual([5]);
  });
  it('calls a visible page without frames stalled, but not a slow start, a hidden page or a sleep', () => {
    expect(stalled(STALL.runningMs + 1, true, true, 1000)).toBe(true);
    expect(stalled(STALL.runningMs + 1, false, true, 1000)).toBe(false);
    expect(stalled(STALL.loadingMs + 1, false, true, 1000)).toBe(true);
    expect(stalled(1e6, true, false, 1000)).toBe(false);
    expect(stalled(1e6, true, true, 60_000)).toBe(false);
  });
  it('has the same numbers in the shell page', () => {
    expect(shell).toContain(`MAX = ${RESTARTS.max}, WINDOW = ${RESTARTS.windowMs}, RETRY = ${RESTARTS.retryMs}`);
  });
});
