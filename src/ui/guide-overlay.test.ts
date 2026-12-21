import { describe, expect, it } from 'vitest';
import { spreadDots } from './guide-overlay';

describe('② dots on the cloth', () => {
  it('dots that crowd together are nudged apart, the rest stay put', () => {
    const out = spreadDots([[331, 353], [340, 349], [600, 600]], [329.7, 352.7]);
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) expect(Math.hypot(out[i][0] - out[j][0], out[i][1] - out[j][1])).toBeGreaterThanOrEqual(17.9);
      expect(Math.hypot(out[i][0] - 329.7, out[i][1] - 352.7)).toBeGreaterThanOrEqual(17.9); // clear of the current ring
    }
    expect(out[2]).toEqual([600, 600]);
  });
  it('is the same every time, even for dots on one spot', () => {
    const a = spreadDots([[100, 100], [100, 100]], null);
    expect(a).toEqual(spreadDots([[100, 100], [100, 100]], null));
    expect(Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])).toBeGreaterThanOrEqual(17.9);
  });
});
