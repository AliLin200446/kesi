/**
 * Outline the ORIGINAL grid's four-connected high-contrast boundaries.
 * Delta E is Euclidean CIE76. Index 0 is the darkest prepared thread
 * (quantize.ts sorts its Lab centres by L). Paint inward on the darker
 * side: width warps at a vertical edge, one row at a horizontal edge.
 * Stop at another original colour, so strokes never flood across islands.
 * Equal L uses the lower palette index as a deterministic tie-break.
 * Masks include boundary cells already using thread 0; interiors stay clear.
 */
export interface OutlineOptions {
  enabled: boolean;
  width: 1 | 2;
  minDeltaE: number;
}

export function applyOutline(
  color: Uint8Array,
  paletteLab: Float32Array,
  warps: number,
  rows: number,
  opt: OutlineOptions,
): { color: Uint8Array; outline: Uint8Array } {
  if (!Number.isInteger(warps) || !Number.isInteger(rows) || warps < 0 || rows < 0 ||
      color.length !== warps * rows) throw new RangeError('Invalid colour grid');
  if (!paletteLab.length || paletteLab.length % 3 || paletteLab.length > 256 * 3 ||
      !paletteLab.every(Number.isFinite) || color.some(c => c * 3 >= paletteLab.length)) {
    throw new RangeError('Invalid Lab palette or colour index');
  }
  if ((opt.width !== 1 && opt.width !== 2) || !Number.isFinite(opt.minDeltaE) || opt.minDeltaE < 0) {
    throw new RangeError('Invalid outline options');
  }
  const out = color.slice();
  const outline = new Uint8Array(color.length);
  if (!opt.enabled) return { color: out, outline };

  function edge(i: number, j: number, vertical: boolean): void {
    const a = color[i], b = color[j];
    if (a === b) return;
    const dl = paletteLab[a * 3] - paletteLab[b * 3];
    const da = paletteLab[a * 3 + 1] - paletteLab[b * 3 + 1];
    const db = paletteLab[a * 3 + 2] - paletteLab[b * 3 + 2];
    if (Math.hypot(dl, da, db) < opt.minDeltaE) return;
    const onI = dl < 0 || (dl === 0 && a < b);
    const start = onI ? i : j;
    const direction = onI ? -1 : 1;
    const width = vertical ? opt.width : 1;
    for (let k = 0; k < width; k++) {
      const at = start + direction * k;
      if (at < 0 || at >= color.length || Math.floor(at / warps) !== Math.floor(start / warps) ||
          color[at] !== color[start]) break;
      out[at] = 0;
      outline[at] = 1;
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let w = 0; w < warps; w++) {
      const i = r * warps + w;
      if (w + 1 < warps) edge(i, i + 1, true);
      if (r + 1 < rows) edge(i, i + warps, false);
    }
  }
  return { color: out, outline };
}
