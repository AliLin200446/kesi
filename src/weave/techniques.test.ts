import { describe, expect, it } from 'vitest';
import { applyTechniqueFlags, paletteToLab } from './techniques';
import { createState, FLAG_SLIT_LEFT, FLAG_TECHNIQUE_MASK, Technique } from './state';

describe('paletteToLab', () => {
  it('maps black, white and mid grey to the expected L*', () => {
    const lab = paletteToLab(new Uint8Array([0, 0, 0, 255, 255, 255, 119, 119, 119]));
    expect(lab[0]).toBeCloseTo(0, 1);
    expect(lab[3]).toBeCloseTo(100, 1);
    expect(lab[6]).toBeCloseTo(50, 0); // sRGB 119 ≈ L* 50
    expect(Math.abs(lab[7]) + Math.abs(lab[8])).toBeLessThan(0.5); // neutral
  });
});

describe('applyTechniqueFlags', () => {
  it('outline wins over qiang, other bits are kept', () => {
    const s = createState(3, 1, 1, new Uint8Array(3), new Uint8Array(3));
    s.flags[2] = FLAG_SLIT_LEFT;
    applyTechniqueFlags(s, new Uint8Array([1, 1, 0]), new Uint8Array([0, 1, 0]));
    expect(s.flags[0] & FLAG_TECHNIQUE_MASK).toBe(Technique.Qiang);
    expect(s.flags[1] & FLAG_TECHNIQUE_MASK).toBe(Technique.Outline);
    expect(s.flags[2] & FLAG_TECHNIQUE_MASK).toBe(Technique.Flat);
    expect(s.flags[2] & FLAG_SLIT_LEFT).toBeTruthy();
  });
});
