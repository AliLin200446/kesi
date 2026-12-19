/**
 * Palette quantisation: k-means in CIE Lab. The result is the set of
 * "prepared weft colours" (备好的色线) for the piece.
 */
import { labToLinear, linearToSrgb, mulberry32 } from './color';

export interface QuantizeResult {
  /** sRGB bytes, 3 per entry, sorted dark -> light. */
  palette: Uint8Array;
  /** Palette index per input point. */
  indices: Uint8Array;
  /** Cells per palette entry. */
  counts: Uint32Array;
}

/**
 * @param lab  n points, 3 floats each (L, a, b)
 * @param k    palette size
 */
export function kmeansLab(lab: Float32Array, k: number, seed = 1, maxIter = 16): QuantizeResult {
  const n = lab.length / 3;
  const rand = mulberry32(seed);
  k = Math.max(1, Math.min(k, n));

  // k-means++ seeding on a subsample (keeps seeding O(sample * k)).
  const sampleSize = Math.min(n, 20000);
  const sample = new Uint32Array(sampleSize);
  for (let i = 0; i < sampleSize; i++) sample[i] = sampleSize === n ? i : Math.floor(rand() * n);
  const centers = new Float32Array(k * 3);
  const d2 = new Float32Array(sampleSize).fill(Infinity);
  let pick = sample[Math.floor(rand() * sampleSize)];
  for (let c = 0; c < k; c++) {
    centers.set(lab.subarray(pick * 3, pick * 3 + 3), c * 3);
    let sum = 0;
    for (let s = 0; s < sampleSize; s++) {
      const p = sample[s] * 3;
      const dl = lab[p] - centers[c * 3];
      const da = lab[p + 1] - centers[c * 3 + 1];
      const db = lab[p + 2] - centers[c * 3 + 2];
      const d = dl * dl + da * da + db * db;
      if (d < d2[s]) d2[s] = d;
      sum += d2[s];
    }
    if (c === k - 1) break;
    let target = rand() * sum;
    pick = sample[sampleSize - 1];
    for (let s = 0; s < sampleSize; s++) {
      target -= d2[s];
      if (target <= 0) {
        pick = sample[s];
        break;
      }
    }
  }

  // Lloyd iterations on all points.
  const assign = new Uint8Array(n);
  const sums = new Float64Array(k * 3);
  const counts = new Uint32Array(k);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = 0;
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      const p = i * 3;
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dl = lab[p] - centers[c * 3];
        const da = lab[p + 1] - centers[c * 3 + 1];
        const db = lab[p + 2] - centers[c * 3 + 2];
        const d = dl * dl + da * da + db * db;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assign[i] !== best || iter === 0) changed++;
      assign[i] = best;
      counts[best]++;
      sums[best * 3] += lab[p];
      sums[best * 3 + 1] += lab[p + 1];
      sums[best * 3 + 2] += lab[p + 2];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] === 0) {
        // Empty cluster: re-seed at a random point.
        const p = Math.floor(rand() * n) * 3;
        centers.set(lab.subarray(p, p + 3), c * 3);
        changed++;
        continue;
      }
      centers[c * 3] = sums[c * 3] / counts[c];
      centers[c * 3 + 1] = sums[c * 3 + 1] / counts[c];
      centers[c * 3 + 2] = sums[c * 3 + 2] / counts[c];
    }
    if (changed === 0) break;
  }

  // Sort dark -> light so the palette strip reads like a rack of thread.
  const order = Array.from({ length: k }, (_, i) => i).sort(
    (a, b) => centers[a * 3] - centers[b * 3],
  );
  const remap = new Uint8Array(k);
  order.forEach((oldIdx, newIdx) => (remap[oldIdx] = newIdx));

  const palette = new Uint8Array(k * 3);
  const sortedCounts = new Uint32Array(k);
  order.forEach((c, i) => {
    const [r, g, b] = labToLinear(centers[c * 3], centers[c * 3 + 1], centers[c * 3 + 2]);
    palette[i * 3] = Math.round(linearToSrgb(r) * 255);
    palette[i * 3 + 1] = Math.round(linearToSrgb(g) * 255);
    palette[i * 3 + 2] = Math.round(linearToSrgb(b) * 255);
    sortedCounts[i] = counts[c];
  });
  const indices = new Uint8Array(n);
  for (let i = 0; i < n; i++) indices[i] = remap[assign[i]];
  return { palette, indices, counts: sortedCounts };
}
