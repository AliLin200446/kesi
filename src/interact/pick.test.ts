import { describe, expect, it } from 'vitest';
import { computeRegions } from '../weave/regions';
import { markSelection, pickAt } from './pick';

// bottom row first: row 0 = 0011, row 1 = 0011
const cells = Uint8Array.of(0, 0, 1, 1, 0, 0, 1, 1);
const reg = computeRegions(cells, 4, 2);

describe('pickAt', () => {
  it('cell centre picks the region; near an edge to another region picks the boundary', () => {
    expect(pickAt(reg, 4, 2, 1, 0, 0.5, 0.5)).toEqual({ kind: 'region', id: 0 });
    expect(pickAt(reg, 4, 2, 1, 0, 0.9, 0.5)).toEqual({ kind: 'boundary', id: 0 });
    expect(pickAt(reg, 4, 2, 2, 1, 0.1, 0.5)).toEqual({ kind: 'boundary', id: 0 });
  });
  it('near an edge inside the same region, or outside the grid', () => {
    expect(pickAt(reg, 4, 2, 0, 0, 0.9, 0.5)).toEqual({ kind: 'region', id: 0 });
    expect(pickAt(reg, 4, 2, 4, 0, 0.5, 0.5)).toBeNull();
  });
});

describe('markSelection', () => {
  it('a boundary marks the cells on both sides of its edges; the higher value wins', () => {
    const m = new Uint8Array(8);
    markSelection(m, reg, 4, { kind: 'region', id: 1 }, 128);
    markSelection(m, reg, 4, { kind: 'boundary', id: 0 }, 255);
    expect([...m]).toEqual([0, 255, 255, 128, 0, 255, 255, 128]);
  });
});
